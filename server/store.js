// Small persistent store for the hackathon prototype. Mutations are serialized
// and written atomically so simultaneous browser sessions do not overwrite
// each other's updates.
const fs = require('node:fs/promises');
const path = require('node:path');
const { randomUUID } = require('node:crypto');

const dataDir = process.env.DATA_DIR || path.join(__dirname, '..', 'data');
const mediaDir = path.join(dataDir, 'media');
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
  return { version:1, profiles, contacts, conversations, messages };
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
    try {
      state = JSON.parse(await fs.readFile(stateFile, 'utf8'));
      if (state.version !== 1) throw new Error('STORE_VERSION_UNSUPPORTED');
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      state = seedStore();
      await writeState(state);
    }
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
    const value = operation(state);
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
  return mutate(data=>{
    const conversation=conversationById(data,String(input.conversationId||''));
    const sender=String(input.senderId||'');
    if (!conversation || !conversation.participantIds.includes(sender)) throw Object.assign(new Error('Conversation not found'),{status:404});
    const recipientId=conversation.participantIds.find(id=>id!==sender);
    const originalText=String(input.originalText||'').trim().slice(0,10000);
    const attachment=input.attachment;
    if (!originalText && !attachment?.mediaId) throw Object.assign(new Error('A message must include text or an attachment'),{status:400});
    const time=now();
    const message={
      id:newId('message'),conversationId:conversation.id,senderId:sender,recipientId,
      originalText,adaptations:{},
      attachments:attachment?.mediaId?[{id:newId('attachment'),mediaId:String(attachment.mediaId),kind:attachment.kind==='photo'?'photo':'voice',mimeType:String(attachment.mimeType||'application/octet-stream'),size:Number(attachment.size)||0}]:[],
      transcription:input.transcription?{text:String(input.transcription.text||'').slice(0,10000),approximate:true}:null,
      createdAt:time,delivery:{[recipientId]:{status:'sent',deliveredAt:null,readAt:null}},
    };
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

async function readMedia(id) {
  await init();
  if (!/^[a-f0-9-]+\.(?:webm|wav|ogg|mp3|m4a|mp4|png|jpe?g|webp)$/i.test(id)) return null;
  try { return await fs.readFile(path.join(mediaDir,id)); } catch(error) { if(error.code==='ENOENT')return null; throw error; }
}

module.exports={workspace,listProfiles,ensureConversation,createProfile,updateProfile,createContact,updateContact,sendMessage,saveAdaptation,markRead,markDelivered,persistMedia,readMedia,mediaDir,newId};
