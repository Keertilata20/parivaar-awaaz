const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const fs = require('node:fs/promises');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');

const projectRoot = path.resolve(__dirname, '..');
const serverPath = path.join(projectRoot, 'server.js');
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));

async function getFreePort() {
  const listener = net.createServer();
  listener.listen(0, '127.0.0.1');
  await once(listener, 'listening');
  const { port } = listener.address();
  await new Promise((resolve, reject) => listener.close(error => error ? reject(error) : resolve()));
  return port;
}

async function startServer(port, dataDir) {
  const child = spawn(process.execPath, [serverPath], {
    cwd:projectRoot,
    env:{ ...process.env, PORT:String(port), DATA_DIR:dataDir, LLM_API_KEY:'', LLM_MODEL:'', ENABLE_DEMO_PROFILES:'true' },
    stdio:['ignore','ignore','pipe'],
  });
  let stderr='';
  child.stderr.setEncoding('utf8');
  child.stderr.on('data', chunk => { stderr+=chunk; });
  const baseUrl=`http://127.0.0.1:${port}`;
  for(let attempt=0;attempt<80;attempt++){
    if(child.exitCode!==null)throw new Error(`Server exited early: ${stderr}`);
    try{
      const response=await fetch(`${baseUrl}/api/health`);
      if(response.ok)return { child, baseUrl, stderr:()=>stderr };
    }catch(_){}
    await delay(100);
  }
  child.kill();
  throw new Error(`Server did not start: ${stderr}`);
}

async function stopServer(child) {
  if(child.exitCode!==null)return;
  child.kill();
  await Promise.race([once(child,'exit'),delay(3000)]);
}

async function jsonRequest(baseUrl, route, body, headers={}) {
  const response=await fetch(`${baseUrl}${route}`,{
    method:'POST',
    headers:{'Content-Type':'application/json',...headers},
    body:JSON.stringify(body),
  });
  return { response, payload:await response.json() };
}

test('voice-only and transcribed voice messages upload, retry, deliver and persist', { timeout:30000 }, async t => {
  const dataDir=await fs.mkdtemp(path.join(os.tmpdir(),'parivaar-voice-test-'));
  const port=await getFreePort();
  let server=await startServer(port,dataDir);
  t.after(async()=>{
    await stopServer(server.child);
    await fs.rm(dataDir,{recursive:true,force:true});
  });

  const status=await fetch(`${server.baseUrl}/api/status`).then(response=>response.json());
  assert.equal(status.llm,false,'the test server should not require LLM credentials');

  const textMessage=await jsonRequest(server.baseUrl,'/api/messages',{
    conversationId:'conversation-demo',senderId:'profile-mira',originalText:'Text flow regression check',
  });
  assert.equal(textMessage.response.status,201,'the existing text-message API remains available');
  assert.equal(textMessage.payload.message.attachments.length,0);
  const textReceiver=await fetch(`${server.baseUrl}/api/workspace?profileId=profile-aarav`).then(response=>response.json());
  assert.ok(textReceiver.messages.some(message=>message.id===textMessage.payload.message.id));

  const audio=Buffer.from(Array.from({length:257},(_,index)=>(index*13)%256));
  const uploadId='voice-upload-retry-001';
  const upload=async()=>{
    const response=await fetch(`${server.baseUrl}/api/media?kind=voice`,{
      method:'POST',
      headers:{'Content-Type':'audio/webm','Idempotency-Key':uploadId},
      body:audio,
    });
    return { response, payload:await response.json() };
  };
  const firstUpload=await upload();
  assert.equal(firstUpload.response.status,201);
  assert.ok(firstUpload.payload.media.id);
  assert.equal(firstUpload.payload.media.status,'pending');
  const mediaId=firstUpload.payload.media.id;
  assert.equal((await fetch(`${server.baseUrl}/api/media/${mediaId}`)).status,404,
    'unconfirmed uploads remain staged and are not exposed as sent media');

  const attachment={
    uploadId,
    mediaId,
    kind:'voice',
    mimeType:'audio/webm',
    size:audio.length,
  };
  const messageBody={
    clientMessageId:uploadId,
    conversationId:'conversation-demo',
    senderId:'profile-aarav',
    originalText:'',
    attachment,
    transcription:null,
  };

  const failedAttempt=await jsonRequest(server.baseUrl,'/api/messages',{
    ...messageBody,
    conversationId:'missing-conversation',
  });
  assert.equal(failedAttempt.response.status,404);
  const transcriptOnly=await jsonRequest(server.baseUrl,'/api/messages',{
    conversationId:'conversation-demo',senderId:'profile-aarav',originalText:'',
    transcription:{text:'only a transcript',approximate:true},
  });
  assert.equal(transcriptOnly.response.status,400,'a transcript alone must not satisfy voice attachment validation');
  assert.match(transcriptOnly.payload.error,/original voice recording/);
  const retriedUpload=await upload();
  assert.equal(retriedUpload.payload.media.id,mediaId,'retry must reuse the staged upload');

  const sent=await jsonRequest(server.baseUrl,'/api/messages',messageBody);
  assert.equal(sent.response.status,201);
  assert.equal(sent.payload.message.originalText,'');
  assert.equal(sent.payload.message.transcription,null,'voice-only messages do not need a transcript');
  assert.equal(sent.payload.message.attachments[0].mediaId,mediaId);

  const repeatedSend=await jsonRequest(server.baseUrl,'/api/messages',messageBody);
  assert.equal(repeatedSend.response.status,201);
  assert.equal(repeatedSend.payload.message.id,sent.payload.message.id,'retry must return the existing message');
  const committedUploadRetry=await upload();
  assert.equal(committedUploadRetry.payload.media.id,mediaId);
  assert.equal(committedUploadRetry.payload.media.status,'committed');
  assert.deepEqual(await fs.readdir(path.join(dataDir,'staging')),[],'committed audio should not remain as an orphan in staging');

  const received=await fetch(`${server.baseUrl}/api/workspace?profileId=profile-mira`).then(response=>response.json());
  const delivered=received.messages.filter(message=>message.clientMessageId===uploadId);
  assert.equal(delivered.length,1,'the receiving profile should see one copy');
  assert.equal(delivered[0].transcription,null);
  assert.equal(delivered[0].attachments[0].mediaId,mediaId);
  const audioResponse=await fetch(`${server.baseUrl}/api/media/${mediaId}`);
  assert.equal(audioResponse.status,200);
  assert.match(audioResponse.headers.get('content-type'),/^audio\/webm/);
  const partial=await fetch(`${server.baseUrl}/api/media/${mediaId}`,{headers:{Range:'bytes=10-29'}});
  assert.equal(partial.status,206,'audio players can request byte ranges for metadata and seeking');
  assert.equal(partial.headers.get('content-range'),`bytes 10-29/${audio.length}`);
  assert.deepEqual(Buffer.from(await partial.arrayBuffer()),audio.subarray(10,30));
  const receivedAudio=await audioResponse.arrayBuffer();
  assert.deepEqual(Buffer.from(receivedAudio),audio,'the receiver retrieves the original uploaded bytes');

  const transcriptUploadId='voice-upload-transcript-002';
  const transcriptUpload=await fetch(`${server.baseUrl}/api/media?kind=voice`,{
    method:'POST',headers:{'Content-Type':'audio/webm','Idempotency-Key':transcriptUploadId},body:audio,
  }).then(response=>response.json());
  const transcriptMessageBody={
    clientMessageId:transcriptUploadId,
    conversationId:'conversation-demo',
    senderId:'profile-mira',
    originalText:'',
    attachment:{uploadId:transcriptUploadId,mediaId:transcriptUpload.media.id,kind:'voice',mimeType:'audio/webm',size:audio.length},
    transcription:{text:'अनुमानित लिखावट',approximate:true},
  };
  const transcriptSent=await jsonRequest(server.baseUrl,'/api/messages',transcriptMessageBody);
  assert.equal(transcriptSent.response.status,201);
  assert.equal(transcriptSent.payload.message.originalText,'');
  assert.deepEqual(transcriptSent.payload.message.transcription,{text:'अनुमानित लिखावट',approximate:true});
  const senderWorkspace=await fetch(`${server.baseUrl}/api/workspace?profileId=profile-aarav`).then(response=>response.json());
  assert.equal(senderWorkspace.messages.filter(message=>message.clientMessageId===transcriptUploadId).length,1);

  const disposableUploadId='voice-discard-test-003';
  const disposable=await fetch(`${server.baseUrl}/api/media`,{
    method:'POST',headers:{'Content-Type':'audio/webm','Idempotency-Key':disposableUploadId},body:audio,
  }).then(response=>response.json());
  const discarded=await fetch(`${server.baseUrl}/api/media/staged/${disposableUploadId}`,{method:'DELETE'}).then(response=>response.json());
  assert.equal(discarded.discarded,true);
  assert.equal((await fetch(`${server.baseUrl}/api/media/${disposable.media.id}`)).status,404);
  assert.deepEqual(await fs.readdir(path.join(dataDir,'staging')),[], 'discard should leave no staged audio orphan');

  await stopServer(server.child);
  server=await startServer(port,dataDir);
  const afterRestart=await fetch(`${server.baseUrl}/api/workspace?profileId=profile-mira`).then(response=>response.json());
  assert.equal(afterRestart.messages.filter(message=>message.clientMessageId===uploadId).length,1);
  const persistedAudio=await fetch(`${server.baseUrl}/api/media/${mediaId}`).then(response=>response.arrayBuffer());
  assert.deepEqual(Buffer.from(persistedAudio),audio,'committed media survives a server restart');
});
