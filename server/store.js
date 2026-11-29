// Small persistent store for the hackathon prototype. Mutations are serialized
// and written atomically so simultaneous browser sessions do not overwrite
// each other's updates.
const fs = require('node:fs/promises');
const path = require('node:path');
const { randomUUID, createHash } = require('node:crypto');

const dataDir = process.env.DATA_DIR || path.join(__dirname, '..', 'data');
const mediaDir = path.join(dataDir, 'media');
const stagingDir = path.join(dataDir, 'staging');
const stateFile = path.join(dataDir, 'store.json');
const DEFAULT_PREFERENCES = {
  preferredLanguage:'hi', preferredScript:'Devanagari', simplifyIncoming:true,
  speechLanguage:'hi-IN', speechRate:0.88, experience:'voice-first',
};
const PREFERENCE_OPTIONS={
  preferredLanguage:['hi','original'],preferredScript:['Devanagari','Latin'],
  speechLanguage:['hi-IN','en-IN'],experience:['standard','voice-first'],
};

function applyPreferences(current,input={}) {
  const next={...current};
  for(const [key,allowed] of Object.entries(PREFERENCE_OPTIONS)){
    if(input[key]!==undefined){if(!allowed.includes(input[key]))throw Object.assign(new Error(`Unsupported ${key}`),{status:400});next[key]=input[key];}
  }
  if(input.simplifyIncoming!==undefined)next.simplifyIncoming=Boolean(input.simplifyIncoming);
  if(input.speechRate!==undefined){const rate=Number(input.speechRate);if(!Number.isFinite(rate)||rate<0.5||rate>1.5)throw Object.assign(new Error('Speech rate must be between 0.5 and 1.5'),{status:400});next.speechRate=rate;}
  return next;
}

const now = () => new Date().toISOString();
const newId = prefix => `${prefix}_${randomUUID()}`;

function seedStore() {
  const time = now();
  if (process.env.ENABLE_DEMO_PROFILES !== 'true') return { version:1, profiles:[], contacts:[], conversations:[], messages:[], uploads:[] };
  const profiles = [
    { id:'profile-aarav', displayName:'Aarav', avatarMediaId:null, preferences:{ ...DEFAULT_PREFERENCES, experience:'standard' }, createdAt:time, updatedAt:time },
    { id:'profile-mira', displayName:'Mira', avatarMediaId:null, preferences:{ ...DEFAULT_PREFERENCES, experience:'voice-first' }, createdAt:time, updatedAt:time },
  ];
  const contacts = [
    { id:'contact-aarav-mira', ownerProfileId:'profile-aarav', profileId:'profile-mira', displayName:'Mira', createdAt:time, updatedAt:time },
    { id:'contact-mira-aarav', ownerProfileId:'profile-mira', profileId:'profile-aarav', displayName:'Aarav', createdAt:time, updatedAt:time },
  ];
  const conversationId = 'conversation-demo';
  const conversations = [{ id:conversationId, participantIds:profiles.map(profile=>profile.id), createdAt:time, updatedAt:time }];
  const messages = [{
    id:'message-demo-1', conversationId, senderId:'profile-aarav', recipientId:'profile-mira',
    originalText:'Mummy kal evening tak pahunch jaunga, genuinely tension mat lo ❤️',
    adaptations:{ 'profile-mira':{ text:'मम्मी, कल शाम तक पहुँच जाऊँगा। सच में, चिंता मत करो।', language:'hi', script:'Devanagari', source:'demo', approximate:false } },
    attachments:[], transcription:null, createdAt:time,
    delivery:{ 'profile-mira':{ status:'delivered', deliveredAt:time, readAt:null } },
  }];
  return { version:1, profiles, contacts, conversations, messages, uploads:[] };
}

let state;
let initPromise;
let writeQueue = Promise.resolve();

async function writeState(next) {
  const tempFile = `${stateFile}.${process.pid}.tmp`;
  await fs.writeFile(tempFile, JSON.stringify(next, null, 2), 'utf8');
  await fs.rename(tempFile, stateFile);
}

async function init() {
  if (state) return state;
  if (!initPromise) initPromise = (async()=>{
    await fs.mkdir(mediaDir, { recursive:true });
    await fs.mkdir(stagingDir, { recursive:true });
    try {
      state = JSON.parse(await fs.readFile(stateFile, 'utf8'));
      if (state.version !== 1) throw new Error('STORE_VERSION_UNSUPPORTED');
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      state = seedStore();
      await writeState(state);
    }
    state.uploads ||= [];
    return state;
  })();
  return initPromise;
}

async function readState() {
  await init();
  await writeQueue;
  return state;
}

function mutate(operation) {
  const result = writeQueue.then(async()=>{
    await init();
    const value = await operation(state);
    await writeState(state);
    return value;
  });
  writeQueue = result.catch(()=>{});
  return result;
}

function profileById(data, id) { return data.profiles.find(profile=>profile.id===id) || null; }
function contactById(data, id) { return data.contacts.find(contact=>contact.id===id) || null; }
function conversationById(data, id) { return data.conversations.find(conversation=>conversation.id===id) || null; }

async function workspace(profileId) {
  const data = await readState();
  const profile = profileById(data, profileId);
  if (!profile) throw Object.assign(new Error('Profile not found'), { status:404 });
  const conversations = data.conversations.filter(conversation=>conversation.participantIds.includes(profileId));
  const conversationIds = new Set(conversations.map(conversation=>conversation.id));
  return {
    profile,
    profiles:data.profiles.map(({id,displayName,avatarMediaId,preferences})=>({id,displayName,avatarMediaId,preferences})),
    contacts:data.contacts.filter(contact=>contact.ownerProfileId===profileId).map(contact=>({
      ...contact, profile:profileById(data,contact.profileId),
    })),
    conversations,
    messages:data.messages.filter(message=>conversationIds.has(message.conversationId)),
  };
}

async function listProfiles() {
  const data=await readState();
  return data.profiles.map(({id,displayName,avatarMediaId,preferences})=>({id,displayName,avatarMediaId,preferences}));
}

async function ensureConversation(profileId, contactId) {
  return mutate(data=>{
    if (!profileById(data,profileId)) throw Object.assign(new Error('Profile not found'),{status:404});
    const contact = contactById(data,contactId);
    if (!contact || contact.ownerProfileId!==profileId) throw Object.assign(new Error('Contact not found'),{status:404});
    const participantIds = [profileId,contact.profileId].sort();
    let conversation = data.conversations.find(item=>item.participantIds.length===2 && item.participantIds.slice().sort().join('|')===participantIds.join('|'));
    if (!conversation) {
      conversation={id:newId('conversation'),participantIds,createdAt:now(),updatedAt:now()};
      data.conversations.push(conversation);
    }
    return conversation;
  });
}

async function createProfile(input) {
  return mutate(data=>{
    const displayName=String(input.displayName||'').trim().slice(0,80);
    if (!displayName) throw Object.assign(new Error('A profile name is required'),{status:400});
    const time=now();
    const profile={id:newId('profile'),displayName,avatarMediaId:null,preferences:applyPreferences(DEFAULT_PREFERENCES,input.preferences),createdAt:time,updatedAt:time};
    data.profiles.push(profile);
    return profile;
  });
}

async function updateProfile(profileId, patch) {
  return mutate(data=>{
    const profile=profileById(data,profileId);
    if (!profile) throw Object.assign(new Error('Profile not found'),{status:404});
    if (patch.displayName !== undefined) {
      const name=String(patch.displayName).trim().slice(0,80);
      if (!name) throw Object.assign(new Error('A profile name is required'),{status:400});
      profile.displayName=name;
    }
    if (patch.avatarMediaId !== undefined) profile.avatarMediaId=patch.avatarMediaId || null;
    if (patch.preferences && typeof patch.preferences==='object') profile.preferences=applyPreferences(profile.preferences,patch.preferences);
    profile.updatedAt=now();
    return profile;
  });
}

async function createContact(ownerProfileId, input) {
  return mutate(data=>{
    if (!profileById(data,ownerProfileId)) throw Object.assign(new Error('Profile not found'),{status:404});
    const other=profileById(data,String(input.profileId||''));
    if (!other || other.id===ownerProfileId) throw Object.assign(new Error('Choose another existing profile'),{status:400});
    let contact=data.contacts.find(item=>item.ownerProfileId===ownerProfileId&&item.profileId===other.id);
    const time=now();
    if (!contact) {
      contact={id:newId('contact'),ownerProfileId,profileId:other.id,displayName:String(input.displayName||other.displayName).trim().slice(0,80)||other.displayName,createdAt:time,updatedAt:time};
      data.contacts.push(contact);
    }
    if (!data.contacts.some(item=>item.ownerProfileId===other.id&&item.profileId===ownerProfileId)) {
      data.contacts.push({id:newId('contact'),ownerProfileId:other.id,profileId:ownerProfileId,displayName:profileById(data,ownerProfileId).displayName,createdAt:time,updatedAt:time});
    }
    return contact;
  });
}

async function updateContact(contactId, ownerProfileId, patch) {
  return mutate(data=>{
    const contact=contactById(data,contactId);
    if (!contact || contact.ownerProfileId!==ownerProfileId) throw Object.assign(new Error('Contact not found'),{status:404});
    if (patch.displayName !== undefined) {
      const name=String(patch.displayName).trim().slice(0,80);
      if (!name) throw Object.assign(new Error('A contact name is required'),{status:400});
      contact.displayName=name;
    }
    contact.updatedAt=now();
    return contact;
  });
}

async function sendMessage(input) {
  return mutate(async data=>{
    const conversation=conversationById(data,String(input.conversationId||''));
    const sender=String(input.senderId||'');
    if (!conversation || !conversation.participantIds.includes(sender)) throw Object.assign(new Error('Conversation not found'),{status:404});
    const recipientId=conversation.participantIds.find(id=>id!==sender);
    const originalText=String(input.originalText||'').trim().slice(0,10000);
    const attachment=input.attachment;
    if (!originalText && !attachment?.mediaId) throw Object.assign(new Error('A message must include text or an uploaded attachment. A transcript alone cannot replace its original voice recording.'),{status:400});
    const clientMessageId=String(input.clientMessageId||'');
    if(clientMessageId){
      if(!/^[A-Za-z0-9_-]{8,128}$/.test(clientMessageId))throw Object.assign(new Error('Invalid client message identifier'),{status:400});
      const previous=data.messages.find(message=>message.clientMessageId===clientMessageId);
      if(previous){
        const sameAttachment=previous.attachments[0]?.mediaId===String(attachment?.mediaId||'');
        if(previous.senderId!==sender||previous.conversationId!==conversation.id||previous.originalText!==originalText||!sameAttachment)throw Object.assign(new Error('This send identifier was already used for a different message'),{status:409});
        return previous;
      }
    }
    const kind=attachment?.kind==='photo'?'photo':'voice';
    let stagedUpload=null;
    if(attachment?.mediaId&&kind==='voice'){
      stagedUpload=data.uploads.find(item=>item.uploadId===String(attachment.uploadId||''));
      if(!stagedUpload||stagedUpload.mediaId!==String(attachment.mediaId)||stagedUpload.kind!=='voice')throw Object.assign(new Error('Voice upload is missing or expired. Please retry sending.'),{status:400});
      if(stagedUpload.status==='committed')throw Object.assign(new Error('Voice upload is already attached to another message'),{status:409});
    }
    const time=now();
    const message={
      id:newId('message'),conversationId:conversation.id,senderId:sender,recipientId,
      ...(clientMessageId?{clientMessageId}:{}),
      originalText,adaptations:{},
      attachments:attachment?.mediaId?[{id:newId('attachment'),mediaId:String(attachment.mediaId),kind,mimeType:String(attachment.mimeType||'application/octet-stream'),size:Number(attachment.size)||0}]:[],
      transcription:input.transcription?{text:String(input.transcription.text||'').slice(0,10000),approximate:true}:null,
      createdAt:time,delivery:{[recipientId]:{status:'sent',deliveredAt:null,readAt:null}},
    };
    if(stagedUpload){
      const stagedPath=path.join(stagingDir,stagedUpload.mediaId);
      const mediaPath=path.join(mediaDir,stagedUpload.mediaId);
      try{await fs.rename(stagedPath,mediaPath);}
      catch(error){
        if(error.code!=='ENOENT')throw error;
        try{await fs.access(mediaPath);}catch(_){throw Object.assign(new Error('Uploaded voice file is unavailable. Please record again.'),{status:409});}
      }
      stagedUpload.status='committed';stagedUpload.messageId=message.id;stagedUpload.committedAt=time;
    }
    data.messages.push(message);
    conversation.updatedAt=time;
    return message;
  });
}

async function saveAdaptation(messageId, profileId, adaptation) {
  return mutate(data=>{
    const message=data.messages.find(item=>item.id===messageId);
    if (!message || message.recipientId!==profileId) throw Object.assign(new Error('Message not found'),{status:404});
    message.adaptations[profileId]={
      text:String(adaptation.text||'').slice(0,10000),language:String(adaptation.language||'hi').slice(0,20),
      script:String(adaptation.script||'Devanagari').slice(0,30),source:String(adaptation.source||'fallback').slice(0,30),approximate:Boolean(adaptation.approximate),
    };
    return message;
  });
}

async function markRead(messageId, profileId) {
  return mutate(data=>{
    const message=data.messages.find(item=>item.id===messageId);
    if (!message || message.recipientId!==profileId) throw Object.assign(new Error('Message not found'),{status:404});
    const delivery=message.delivery[profileId] ||= {status:'sent',deliveredAt:null,readAt:null};
    delivery.status='read';
    delivery.deliveredAt ||= now();
    delivery.readAt=now();
    return message;
  });
}

async function markDelivered(messageId, profileId) {
  return mutate(data=>{
    const message=data.messages.find(item=>item.id===messageId);
    if (!message || message.recipientId!==profileId) throw Object.assign(new Error('Message not found'),{status:404});
    const delivery=message.delivery[profileId] ||= {status:'sent',deliveredAt:null,readAt:null};
    delivery.deliveredAt ||= now();
    if (!delivery.readAt) delivery.status='delivered';
    return message;
  });
}

async function persistMedia(id, buffer) {
  await init();
  await fs.writeFile(path.join(mediaDir,id),buffer,{flag:'wx'});
}

async function stageMedia(uploadId, buffer, mimeType, extension) {
  if(!/^[A-Za-z0-9_-]{8,128}$/.test(uploadId))throw Object.assign(new Error('A valid upload identifier is required'),{status:400});
  const digest=createHash('sha256').update(buffer).digest('hex');
  return mutate(async data=>{
    let existing=data.uploads.find(item=>item.uploadId===uploadId);
    if(existing){
      if(existing.sha256!==digest||existing.mimeType!==mimeType)throw Object.assign(new Error('Upload identifier was reused with different audio'),{status:409});
      return {id:existing.mediaId,url:`/api/media/${existing.mediaId}`,kind:existing.kind,mimeType:existing.mimeType,size:existing.size,status:existing.status};
    }
    const mediaId=`${randomUUID()}${extension}`;
    const stagedPath=path.join(stagingDir,mediaId);
    await fs.writeFile(stagedPath,buffer,{flag:'wx'});
    const entry={uploadId,mediaId,kind:'voice',mimeType,size:buffer.length,sha256:digest,status:'pending',createdAt:now()};
    data.uploads.push(entry);
    try{await writeState(data);}
    catch(error){data.uploads=data.uploads.filter(item=>item!==entry);await fs.rm(stagedPath,{force:true});throw error;}
    return {id:mediaId,url:`/api/media/${mediaId}`,kind:entry.kind,mimeType,size:entry.size,status:entry.status};
  });
}

async function discardStagedMedia(uploadId) {
  return mutate(async data=>{
    const entry=data.uploads.find(item=>item.uploadId===uploadId);
    if(!entry||entry.status==='committed')return {discarded:false};
    await fs.rm(path.join(stagingDir,entry.mediaId),{force:true});
    data.uploads=data.uploads.filter(item=>item!==entry);
    return {discarded:true};
  });
}

async function cleanupExpiredUploads(maxAgeMs=24*60*60*1000) {
  return mutate(async data=>{
    const cutoff=Date.now()-maxAgeMs;
    const expired=data.uploads.filter(item=>item.status==='pending'&&Date.parse(item.createdAt)<cutoff);
    for(const item of expired)await fs.rm(path.join(stagingDir,item.mediaId),{force:true});
    if(expired.length)data.uploads=data.uploads.filter(item=>!expired.includes(item));
    return expired.length;
  });
}

async function readMedia(id) {
  await init();
  if (!/^[a-f0-9-]+\.(?:webm|wav|ogg|mp3|m4a|mp4|png|jpe?g|webp)$/i.test(id)) return null;
  try { return await fs.readFile(path.join(mediaDir,id)); } catch(error) { if(error.code==='ENOENT')return null; throw error; }
}

module.exports={workspace,listProfiles,ensureConversation,createProfile,updateProfile,createContact,updateContact,sendMessage,saveAdaptation,markRead,markDelivered,persistMedia,stageMedia,discardStagedMedia,cleanupExpiredUploads,readMedia,mediaDir,newId};
