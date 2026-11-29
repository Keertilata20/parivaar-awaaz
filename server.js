// Dependency-free static server and JSON API for the shared messenger prototype.
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const store = require('./server/store');

const builtRoot = path.join(__dirname, 'dist');
const root = fs.existsSync(builtRoot) ? builtRoot : path.join(__dirname, 'public');
const port = Number(process.env.PORT || 3000);
const { LLM_API_KEY:key, LLM_BASE_URL:base='https://api.openai.com/v1', LLM_MODEL:model } = process.env;
const maxMediaBytes = Number(process.env.MAX_MEDIA_BYTES || 12 * 1024 * 1024);
const types = {'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.webp':'image/webp'};
const systemPrompt = 'Rewrite the message into clear, natural, simple Hindi in Devanagari for its recipient. Replace unnecessary English words with common Hindi where natural. Preserve names, numbers, dates, times, intent, tone and facts. Do not add or remove meaning. Return only the rewritten Hindi text.';

const sendJson=(res,status,payload)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(payload));};
const sendError=(res,error)=>sendJson(res,error.status||500,{error:error.message||'Internal server error'});

async function readBuffer(req,limit) {
  const chunks=[];let size=0;
  for await (const chunk of req) {
    size+=chunk.length;
    if(size>limit) throw Object.assign(new Error('Request body is too large'),{status:413});
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

async function readJson(req) {
  const body=await readBuffer(req,1024*1024);
  try { return JSON.parse(body.toString('utf8')||'{}'); }
  catch(_) { throw Object.assign(new Error('Invalid JSON request'),{status:400}); }
}

async function rewrite(text) {
  if(!key||!model) return {error:'AI rewrite is not configured'};
  try {
    const response=await fetch(base.replace(/\/$/, '')+'/chat/completions',{
      method:'POST',headers:{'Content-Type':'application/json',Authorization:`Bearer ${key}`},
      body:JSON.stringify({model,messages:[{role:'system',content:systemPrompt},{role:'user',content:text}],temperature:0.2}),
      signal:AbortSignal.timeout(5000),
    });
    if(!response.ok) return {error:`Rewrite provider returned ${response.status}`};
    const data=await response.json();
    const result=(data.choices?.[0]?.message?.content||'').trim();
    if(!result||!/[ऀ-ॿ]/.test(result)) return {error:'No usable Hindi rewrite'};
    return {text:result};
  } catch(_) { return {error:'Rewrite service unavailable'}; }
}

async function routeApi(req,res,url) {
  const pathname=url.pathname;
  if(pathname==='/api/health'&&req.method==='GET')return sendJson(res,200,{ok:true,service:'parivaar-awaaz'});
  if(pathname==='/api/status'&&req.method==='GET')return sendJson(res,200,{llm:Boolean(key&&model)});
  if(pathname==='/api/profiles'&&req.method==='GET')return sendJson(res,200,{profiles:await store.listProfiles()});
  if(pathname==='/api/profiles'&&req.method==='POST')return sendJson(res,201,{profile:await store.createProfile(await readJson(req))});
  if(pathname==='/api/workspace'&&req.method==='GET')return sendJson(res,200,await store.workspace(url.searchParams.get('profileId')));

  let match=pathname.match(/^\/api\/profiles\/([^/]+)$/);
  if(match&&req.method==='PATCH')return sendJson(res,200,{profile:await store.updateProfile(decodeURIComponent(match[1]),await readJson(req))});
  match=pathname.match(/^\/api\/profiles\/([^/]+)\/contacts$/);
  if(match&&req.method==='POST')return sendJson(res,201,{contact:await store.createContact(decodeURIComponent(match[1]),await readJson(req))});
  match=pathname.match(/^\/api\/contacts\/([^/]+)$/);
  if(match&&req.method==='PATCH'){
    const body=await readJson(req);return sendJson(res,200,{contact:await store.updateContact(decodeURIComponent(match[1]),String(body.ownerProfileId||''),body)});
  }
  if(pathname==='/api/conversations'&&req.method==='POST'){
    const body=await readJson(req);return sendJson(res,200,{conversation:await store.ensureConversation(String(body.profileId||''),String(body.contactId||''))});
  }
  if(pathname==='/api/messages'&&req.method==='POST')return sendJson(res,201,{message:await store.sendMessage(await readJson(req))});
  match=pathname.match(/^\/api\/messages\/([^/]+)\/adaptation$/);
  if(match&&req.method==='PUT'){
    const body=await readJson(req);return sendJson(res,200,{message:await store.saveAdaptation(decodeURIComponent(match[1]),String(body.profileId||''),body.adaptation||{})});
  }
  match=pathname.match(/^\/api\/messages\/([^/]+)\/read$/);
  if(match&&req.method==='POST'){
    const body=await readJson(req);return sendJson(res,200,{message:await store.markRead(decodeURIComponent(match[1]),String(body.profileId||''))});
  }
  match=pathname.match(/^\/api\/messages\/([^/]+)\/delivered$/);
  if(match&&req.method==='POST'){
    const body=await readJson(req);return sendJson(res,200,{message:await store.markDelivered(decodeURIComponent(match[1]),String(body.profileId||''))});
  }
  if(pathname==='/api/rewrite'&&req.method==='POST'){
    const body=await readJson(req);const text=String(body.text||'').trim();
    if(!text)return sendJson(res,400,{error:'Message is empty'});
    return sendJson(res,200,await rewrite(text));
  }
  if(pathname==='/api/media'&&req.method==='POST'){
    const mimeType=String(req.headers['content-type']||'').split(';')[0].toLowerCase();
    const extensions={'audio/webm':'.webm','audio/wav':'.wav','audio/ogg':'.ogg','audio/mpeg':'.mp3','audio/mp4':'.m4a','video/mp4':'.mp4','image/png':'.png','image/jpeg':'.jpg','image/webp':'.webp'};
    const extension=extensions[mimeType];
    if(!extension)throw Object.assign(new Error('Unsupported media type'),{status:415});
    const bytes=await readBuffer(req,maxMediaBytes);
    if(!bytes.length)throw Object.assign(new Error('Media file is empty'),{status:400});
    const kind=mimeType.startsWith('image/')?'photo':'voice';
    if(kind==='voice'){
      const uploadId=String(req.headers['idempotency-key']||'');
      if(!uploadId)throw Object.assign(new Error('Voice upload requires an idempotency key'),{status:400});
      const media=await store.stageMedia(uploadId,bytes,mimeType,extension);
      return sendJson(res,201,{media});
    }
    const mediaId=`${randomUUID()}${extension}`;
    await store.persistMedia(mediaId,bytes);
    return sendJson(res,201,{media:{id:mediaId,url:`/api/media/${mediaId}`,kind,mimeType,size:bytes.length}});
  }
  match=pathname.match(/^\/api\/media\/staged\/([^/]+)$/);
  if(match&&req.method==='DELETE'){
    return sendJson(res,200,await store.discardStagedMedia(decodeURIComponent(match[1])));
  }
  match=pathname.match(/^\/api\/media\/([^/]+)$/);
  if(match&&req.method==='GET'){
    const mediaId=decodeURIComponent(match[1]);const bytes=await store.readMedia(mediaId);
    if(!bytes){res.writeHead(404);return res.end('Not found');}
    const ext=path.extname(mediaId).toLowerCase();
    const mimeType={'.webm':'audio/webm','.wav':'audio/wav','.ogg':'audio/ogg','.mp3':'audio/mpeg','.m4a':'audio/mp4','.mp4':'video/mp4','.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.webp':'image/webp'}[ext]||'application/octet-stream';
    const range=req.headers.range?.match(/^bytes=(\d*)-(\d*)$/);
    const commonHeaders={'Content-Type':mimeType,'Accept-Ranges':'bytes','Cache-Control':'public, max-age=31536000, immutable','X-Content-Type-Options':'nosniff'};
    if(range){
      let start=range[1]?Number(range[1]):null;
      let end=range[2]?Number(range[2]):null;
      if(start===null){const suffixLength=end;start=Math.max(0,bytes.length-suffixLength);end=bytes.length-1;}
      else if(end===null||end>=bytes.length)end=bytes.length-1;
      if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<0||start>=bytes.length||end<start){
        res.writeHead(416,{...commonHeaders,'Content-Range':`bytes */${bytes.length}`});return res.end();
      }
      const chunk=bytes.subarray(start,end+1);
      res.writeHead(206,{...commonHeaders,'Content-Length':chunk.length,'Content-Range':`bytes ${start}-${end}/${bytes.length}`});
      return res.end(chunk);
    }
    res.writeHead(200,{...commonHeaders,'Content-Length':bytes.length});
    return res.end(bytes);
  }
  return sendJson(res,404,{error:'API endpoint not found'});
}

const server=http.createServer(async(req,res)=>{
  const url=new URL(req.url,'http://localhost');
  try {
    if(url.pathname.startsWith('/api/'))return await routeApi(req,res,url);
    let pathname;
    try { pathname=decodeURIComponent(url.pathname); } catch(_) { res.writeHead(400);return res.end('Bad request'); }
    const relative=pathname==='/'?'index.html':pathname.replace(/^\/+/, '');
    const file=path.resolve(root,relative);
    if(!file.startsWith(root+path.sep)&&file!==root){res.writeHead(403);return res.end('Forbidden');}
    fs.readFile(file,(error,data)=>{
      if(error){res.writeHead(404,{'Content-Type':'text/plain; charset=utf-8'});return res.end('Not found');}
      res.writeHead(200,{'Content-Type':types[path.extname(file)]||'application/octet-stream','X-Content-Type-Options':'nosniff'});res.end(data);
    });
  } catch(error) {
    if(!res.headersSent)sendError(res,error);else res.destroy();
  }
});

server.listen(port,'0.0.0.0',()=>console.log(`Parivaar Awaaz running on port ${port}`));
store.cleanupExpiredUploads().catch(error=>console.error('Staged voice cleanup failed:',error));
const cleanupTimer=setInterval(()=>store.cleanupExpiredUploads().catch(error=>console.error('Staged voice cleanup failed:',error)),60*60*1000);
cleanupTimer.unref();
