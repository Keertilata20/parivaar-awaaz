import { renderFamily } from './components/familyView.js';
import { renderMother } from './components/motherView.js';
import { renderSettings } from './components/settingsView.js';
import { api } from './services/api.js';
import { adaptMessage, transliterateDevanagari } from './services/rewrite.js';
import { speak, stopSpeaking, beginCapture, endCapture, cancelCapture, releaseCapture, speechSupport } from './services/speech.js';

const root=document.getElementById('app');
const state={profile:null,profiles:[],contacts:[],conversations:[],messages:[],activeContactId:null,activeConversationId:null,searchQuery:'',draftByConversation:{},mobileView:window.matchMedia?.('(max-width: 720px)').matches?'list':'chat',settingsOpen:false,loading:true,error:'',voiceState:'idle',isSpeaking:false,speechToken:0,transcript:'',recordingSeconds:0,currentAudio:null,currentBlob:null,pendingUploadId:null,pendingMedia:null,sendingVoice:false,recognitionError:'',toast:'',pollSnapshot:''};
let toastTimer,recordingTimer,recordingLimitTimer,pollTimer,loadingWorkspace=false;
let renderedConversationId=null,renderedLastMessageId=null,renderedMode=null;
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const currentPreferences=()=>state.profile?.preferences||{};
const activeContact=()=>state.contacts.find(contact=>contact.id===state.activeContactId)||state.contacts[0]||null;
const draftKey=(profileId,conversationId)=>`${profileId}:${conversationId}`;

function showToast(message){state.toast=message;render();clearTimeout(toastTimer);toastTimer=setTimeout(()=>{state.toast='';render();},2800);}
function setWorkspace(data,{announceNew=false}={}){
  const snapshot=JSON.stringify(data);
  if(snapshot===state.pollSnapshot){state.loading=false;state.error='';return;}
  const previous=new Set(state.messages.map(message=>message.id));
  state.profile=data.profile;state.profiles=data.profiles;state.contacts=data.contacts;state.conversations=data.conversations;state.messages=data.messages;
  if(!state.activeContactId||!state.contacts.some(contact=>contact.id===state.activeContactId))state.activeContactId=state.contacts[0]?.id||null;
  const selected=activeContact();state.activeConversationId=state.conversations.find(conversation=>conversation.participantIds.includes(state.profile.id)&&conversation.participantIds.includes(selected?.profileId))?.id||null;
  if(state.profile.preferences.experience)state.mode=state.profile.preferences.experience;
  state.pollSnapshot=snapshot;state.loading=false;state.error='';render({preserveCapture:state.voiceState==='recording'});
  const incoming=state.messages.filter(message=>!previous.has(message.id)&&message.recipientId===state.profile.id);
  for(const message of incoming){
    prepareIncoming(message,{announce:announceNew&&state.mode==='voice-first'});
    const delivered=message.conversationId===state.activeConversationId?api.markRead(message.id,state.profile.id):api.markDelivered(message.id,state.profile.id);
    delivered.catch(error=>console.warn('Could not update message delivery state',error));
  }
}
async function loadWorkspace({announceNew=false}={}){
  if(loadingWorkspace||!state.profile)return;
  loadingWorkspace=true;
  try{setWorkspace(await api.workspace(state.profile.id),{announceNew});}catch(error){state.error=error.message;state.loading=false;render();}finally{loadingWorkspace=false;}
}
async function bootstrap(){
  try{
    const profiles=await api.profiles();state.profiles=profiles;
    if(!profiles.length)throw new Error('No profiles are available.');
    const saved=sessionStorage.getItem('parivaar-profile');
    const profile=profiles.find(item=>item.id===saved)||profiles.find(item=>item.preferences?.experience==='voice-first')||profiles[0];state.profile=profile;
    await loadWorkspace();
    if(!state.activeConversationId&&activeContact())await selectContact(activeContact().id,false);
    pollTimer=setInterval(()=>loadWorkspace({announceNew:true}),2500);
  }catch(error){state.loading=false;state.error=error.message;render();}
}
function render({preserveCapture=false}={}){
  if(!root)return;
  if(preserveCapture&&state.voiceState==='recording'&&root.firstElementChild)return;
  if(state.loading){root.innerHTML='<main class="app-shell"><div class="loading-state">Opening your conversations…</div></main>';return;}
  const common={profile:state.profile,profiles:state.profiles,contacts:state.contacts,conversations:state.conversations,messages:state.messages,activeContactId:state.activeContactId,activeConversationId:state.activeConversationId,profileId:state.profile?.id,searchQuery:state.searchQuery,draftText:state.draftByConversation[draftKey(state.profile?.id,state.activeConversationId)]||'',mobileView:state.mobileView,voiceState:state.voiceState,isSpeaking:state.isSpeaking,sendingVoice:state.sendingVoice,transcript:state.transcript,recordingSeconds:state.recordingSeconds,currentAudioUrl:state.currentAudio,recognitionError:state.recognitionError};
  const body=state.mode==='standard'?renderFamily(common):renderMother(common);
  const profileOptions=state.profiles.map(profile=>`<option value="${esc(profile.id)}" ${profile.id===state.profile.id?'selected':''}>${esc(profile.displayName)}</option>`).join('');
  const profilePhoto=state.profile.avatarMediaId?`<img class="topbar-avatar" src="/api/media/${encodeURIComponent(state.profile.avatarMediaId)}" alt="">`:`<span class="topbar-avatar avatar-monogram" style="--person-hue:${Array.from(String(state.profile.displayName||'?')).reduce((sum,char)=>sum+char.charCodeAt(0),0)%360}" aria-hidden="true">${esc(Array.from(String(state.profile.displayName||'?').trim())[0]||'?')}</span>`;
  const previousScrollArea=root.querySelector('#message-list, .voice-reading-area');
  const previousScrollTop=previousScrollArea?.scrollTop||0;
  const previousWasVisible=Boolean(previousScrollArea?.clientHeight);
  const wasNearBottom=previousScrollArea?previousScrollArea.scrollHeight-previousScrollArea.scrollTop-previousScrollArea.clientHeight<64:true;
  const conversationMessages=state.messages.filter(message=>message.conversationId===state.activeConversationId);
  const newestMessageId=conversationMessages.at(-1)?.id||null;
  const conversationChanged=state.activeConversationId!==renderedConversationId;
  const modeChanged=state.mode!==renderedMode;
  const newestMessageChanged=newestMessageId!==renderedLastMessageId;
  root.innerHTML=`<div class="app-shell" data-mode="${state.mode}">
    <header class="topbar">
      <a class="brand" href="/" aria-label="Parivaar Awaaz home"><span class="brand-mark">${brandIcon}</span><span class="brand-copy"><span class="brand-name">Parivaar Awaaz</span><span class="brand-tag">Communication without barriers.</span></span></a>
      <div class="topbar-tools">
        <div class="profile-control">${profilePhoto}<label><span>PROFILE</span><select id="profile-picker" aria-label="Switch profile">${profileOptions}</select></label><button class="profile-settings" data-action="open-settings" aria-label="Profile and preferences">${settingsIcon}</button></div>
        <nav class="mode-switch" aria-label="Choose your experience"><span class="mode-label">EXPERIENCE</span><div class="mode-options"><button class="${state.mode==='standard'?'active':''}" data-action="switch-mode" data-mode="standard">Standard</button><button class="${state.mode==='voice-first'?'active':''}" data-action="switch-mode" data-mode="voice-first">Voice-first</button></div></nav>
      </div>
    </header>
    <main class="stage">${state.error?`<section class="error-state" role="alert"><span class="error-mark">!</span><strong>Couldn’t load your conversations.</strong><span>${esc(state.error)}</span><button class="secondary-btn" data-action="retry">Try again</button></section>`:body}</main>
    <div class="app-footer"><span>One conversation, two ways to connect.</span><span class="footer-dot"></span><span>${state.mode==='standard'?'Everyday messages':'Listening and speaking'}</span></div>
  </div>${state.settingsOpen?renderSettings(common):''}${state.toast?`<div class="toast" role="status">${esc(state.toast)}</div>`:''}`;
  const scrollArea=state.mode==='standard'?root.querySelector('#message-list'):root.querySelector('.voice-reading-area');
  if(scrollArea){
    if(!previousWasVisible||conversationChanged||modeChanged)scrollArea.scrollTop=state.mode==='standard'?scrollArea.scrollHeight:0;
    else if(newestMessageChanged&&wasNearBottom)scrollArea.scrollTop=scrollArea.scrollHeight;
    else scrollArea.scrollTop=previousScrollTop;
  }
  renderedConversationId=state.activeConversationId;renderedLastMessageId=newestMessageId;renderedMode=state.mode;
}
async function selectContact(id,create=true){
  state.activeContactId=id;state.mobileView='chat';const contact=state.contacts.find(item=>item.id===id);if(!contact)return;
  try{let conversation=state.conversations.find(item=>item.participantIds.includes(state.profile.id)&&item.participantIds.includes(contact.profileId));if(!conversation&&create)conversation=await api.ensureConversation(state.profile.id,id);state.activeConversationId=conversation?.id||null;render();await markConversationRead();}catch(error){showToast(error.message);}
}
async function markConversationRead(){
  const incoming=state.messages.filter(message=>message.conversationId===state.activeConversationId&&message.recipientId===state.profile.id&&!message.delivery?.[state.profile.id]?.readAt);
  for(const message of incoming){try{await api.markRead(message.id,state.profile.id);}catch(error){console.warn('Could not mark message read',error);}}
  if(incoming.length)await loadWorkspace();
}
async function displayText(message){
  const pref=currentPreferences();
  if(pref.preferredLanguage==='original'||!pref.simplifyIncoming)return {text:message.originalText,language:'original',source:'original',approximate:false};
  const stored=message.adaptations?.[state.profile.id];
  const adapted=stored?.text?stored:await adaptMessage(message.originalText);
  if(!adapted.text)return {text:message.originalText,language:'original',source:'fallback-unavailable',approximate:true};
  let text=adapted.text,script='Devanagari';
  if(pref.preferredScript==='Latin'&&adapted.script!=='Latin'){text=transliterateDevanagari(text);script='Latin';}
  const result={...adapted,text,language:'hi',script};
  if(!stored?.text){
    try{await api.saveAdaptation(message.id,state.profile.id,{...adapted,text:adapted.text,script:'Devanagari'});await loadWorkspace();}catch(error){console.warn('Could not save message adaptation',error);}
  }
  return result;
}
async function prepareIncoming(message,{announce=false}={}){
  const adapted=await displayText(message);if(announce&&adapted.text){const contact=state.contacts.find(item=>item.profileId===message.senderId);await readAloud(`${contact?.displayName||'आपके अपने'} का संदेश आया है। ${adapted.text}`);}
}
async function textForMessage(message){
  if(message.senderId===state.profile.id)return message.originalText||message.transcription?.text||'';
  return (await displayText(message)).text;
}
async function readAloud(text){
  if(!text||['recording','starting','stopping'].includes(state.voiceState))return;
  const token=++state.speechToken;state.isSpeaking=true;render();
  const result=await speak(text,{lang:currentPreferences().speechLanguage||'hi-IN',rate:Number(currentPreferences().speechRate)||0.88});
  if(token===state.speechToken){state.isSpeaking=false;render();}
  console.info('Parivaar Awaaz speech result',{status:result.status,voice:result.voice||null,reason:result.reason||null});
  if(result.status==='no-voice')showToast('इस उपकरण में हिंदी आवाज़ उपलब्ध नहीं है। Android में Text-to-speech सेटिंग से हिंदी आवाज़ जोड़कर फिर कोशिश करें।');
  else if(result.status==='failed')showToast('हिंदी आवाज़ नहीं चल सकी। Text-to-speech में हिंदी आवाज़ चालू करके फिर कोशिश करें; मूल संदेश भी उपलब्ध है।');
  return result;
}
function clearRecordingTimers(){clearInterval(recordingTimer);clearTimeout(recordingLimitTimer);recordingTimer=recordingLimitTimer=null;}
function syncCaptureFeedback(){
  root.querySelectorAll('[data-recording-clock]').forEach(node=>{node.textContent=state.mode==='standard'?`${state.recordingSeconds}s · up to 60s`:`${state.recordingSeconds} सेकंड`;});
  root.querySelectorAll('[data-live-transcript]').forEach(node=>{node.textContent=state.transcript||'आप बोलिए…';node.classList.toggle('has-transcript',Boolean(state.transcript));});
  root.querySelectorAll('[data-capture-note]').forEach(node=>{node.hidden=!state.recognitionError;});
}
function revokeAudio(url){if(url?.startsWith('blob:'))URL.revokeObjectURL(url);}
function newIdempotencyId(){return globalThis.crypto?.randomUUID?.()||`voice-${Date.now()}-${Math.random().toString(36).slice(2)}`;}
async function startRecording(){
  if(state.voiceState==='recording')return stopRecording();if(['starting','stopping'].includes(state.voiceState)||state.isSpeaking)return;
  stopSpeaking();state.pendingUploadId=newIdempotencyId();state.pendingMedia=null;state.currentBlob=null;state.voiceState='starting';state.transcript='';state.recordingSeconds=0;state.recognitionError='';render();
  try{await beginCapture({onTranscript:text=>{state.transcript=text;syncCaptureFeedback();},onRecognitionError:error=>{state.recognitionError=error;syncCaptureFeedback();}});state.voiceState='recording';render();recordingTimer=setInterval(()=>{state.recordingSeconds++;syncCaptureFeedback();},1000);recordingLimitTimer=setTimeout(()=>stopRecording(),60000);}
  catch(error){await releaseCapture();state.voiceState='idle';render();const denied=error.name==='NotAllowedError'||error.name==='PermissionDeniedError';const message=error.message==='MIC_REQUIRES_HTTPS'?'माइक चलाने के लिए यह वेबसाइट सुरक्षित HTTPS पते से खोलें।':error.message==='MIC_UNAVAILABLE'?'इस ब्राउज़र में माइक रिकॉर्डिंग उपलब्ध नहीं है।':error.message==='AUDIO_FORMAT_UNAVAILABLE'?'इस ब्राउज़र की रिकॉर्डिंग को भेजने योग्य ऑडियो में नहीं बदला जा सका। Chrome में फिर कोशिश करें।':denied?'माइक की अनुमति नहीं मिली। ब्राउज़र की साइट सेटिंग में माइक की अनुमति दें।':error.name==='NotFoundError'?'इस उपकरण में माइक नहीं मिला।':error.name==='NotReadableError'?'माइक अभी किसी दूसरी ऐप में उपयोग हो रहा है। उसे बंद करके फिर कोशिश करें।':'माइक चालू नहीं हो सका। अनुमति जाँचकर फिर कोशिश करें।';showToast(message);}
}
async function stopRecording(){
  if(state.voiceState!=='recording')return;clearRecordingTimers();state.voiceState='stopping';render();
  const result=await endCapture();revokeAudio(state.currentAudio);state.currentBlob=result.blob;state.currentAudio=result.blob?URL.createObjectURL(result.blob):null;state.transcript=result.text||state.transcript||'';if(!result.blob)state.recognitionError||='empty-recording';state.voiceState='review';render();
  await readAloud(state.transcript?`आपने कहा: ${state.transcript}। क्या मैं भेज दूँ?`:result.blob?'आपकी आवाज़ सुरक्षित है। क्या मैं सिर्फ़ आवाज़ भेज दूँ?':'रिकॉर्डिंग सुरक्षित नहीं हो सकी।');
}
async function confirmSend(){
  if(state.sendingVoice)return;
  const blob=state.currentBlob;if(!blob){showToast('आवाज़ सुरक्षित नहीं है। कृपया फिर से रिकॉर्ड करें।');return;}
  if(!state.pendingUploadId)state.pendingUploadId=newIdempotencyId();
  state.sendingVoice=true;render();
  try{
    if(!state.pendingMedia)state.pendingMedia=await api.upload(blob,'voice',{uploadId:state.pendingUploadId});
    const media=state.pendingMedia;
    const attachment={uploadId:state.pendingUploadId,mediaId:media.id,kind:'voice',mimeType:media.mimeType||blob.type||'audio/webm',size:media.size||blob.size};
    await api.sendMessage({clientMessageId:state.pendingUploadId,conversationId:state.activeConversationId,senderId:state.profile.id,originalText:'',attachment,transcription:state.transcript.trim()?{text:state.transcript.trim(),approximate:true}:null});
    revokeAudio(state.currentAudio);state.currentAudio=null;state.currentBlob=null;state.pendingUploadId=null;state.pendingMedia=null;state.voiceState='idle';state.transcript='';state.recordingSeconds=0;state.recognitionError='';await loadWorkspace();await readAloud('भेज दिया।');showToast('Voice message sent');
  }catch(error){showToast(`आवाज़ भेजी नहीं जा सकी: ${error.message} आप फिर कोशिश कर सकते हैं।`);}
  finally{state.sendingVoice=false;render();}
}
async function discardVoiceReply(){
  const uploadId=state.pendingUploadId;
  revokeAudio(state.currentAudio);state.currentAudio=null;state.currentBlob=null;state.pendingMedia=null;state.pendingUploadId=null;state.voiceState='idle';state.transcript='';state.recordingSeconds=0;state.recognitionError='';render();
  if(uploadId)try{await api.discardStagedMedia(uploadId);}catch(error){console.warn('Could not discard staged audio',error);}
}
async function sendText(text){
  const conversation=state.conversations.find(item=>item.id===state.activeConversationId)||await api.ensureConversation(state.profile.id,state.activeContactId);state.activeConversationId=conversation.id;
  await api.sendMessage({conversationId:conversation.id,senderId:state.profile.id,originalText:text});delete state.draftByConversation[draftKey(state.profile.id,conversation.id)];await loadWorkspace();
}
async function setExperience(mode){state.mode=mode;try{state.profile=await api.updateProfile(state.profile.id,{preferences:{experience:mode}});render();}catch(error){showToast(error.message);}}
async function uploadProfilePhoto(file){if(!file)return;try{const media=await api.upload(file,'photo');state.profile=await api.updateProfile(state.profile.id,{avatarMediaId:media.id});await loadWorkspace();state.settingsOpen=true;render();showToast('Profile photo saved');}catch(error){showToast(`Photo could not be saved: ${error.message}`);}}

root.addEventListener('click',async event=>{
  const button=event.target.closest('[data-action]');if(!button)return;const action=button.dataset.action;
  try{
    if(action==='switch-mode')await setExperience(button.dataset.mode);
    else if(action==='select-contact')await selectContact(button.dataset.id);
    else if(action==='back-to-conversations'){state.mobileView='list';render();}
    else if(action==='open-settings'){state.settingsOpen=true;render();}
    else if(action==='close-settings'&&(event.target===button||button.matches('.icon-btn'))){state.settingsOpen=false;render();}
    else if(action==='retry')await loadWorkspace();
    else if(action==='retry-audio'){
      const panel=button.closest('.message-audio, .received-audio-block');
      const audio=panel?.querySelector('audio');
      const status=panel?.querySelector('.audio-playback-status');
      if(!audio) return;
      button.hidden=true;if(status)status.hidden=true;
      audio.load();
      try{await audio.play();}catch(error){if(status){status.textContent=error.name==='NotAllowedError'?'सुनने के लिए ऑडियो पर चलाएँ दबाएँ।':'रिकॉर्डिंग नहीं चल सकी। इंटरनेट जाँचकर फिर कोशिश करें।';status.hidden=false;}button.hidden=false;}
    }
    else if(action==='toggle-record')await startRecording();
    else if(action==='cancel-recording'){clearRecordingTimers();await cancelCapture();await discardVoiceReply();}
    else if(action==='confirm-send')await confirmSend();
    else if(action==='discard-reply')await discardVoiceReply();
    else if(action==='read-message'||action==='replay-message'){const message=state.messages.find(item=>item.id===button.dataset.id)||state.messages.filter(item=>item.conversationId===state.activeConversationId&&item.recipientId===state.profile.id).at(-1);if(message)await readAloud(await textForMessage(message));}
    else if(action==='open-original'){const message=state.messages.find(item=>item.id===button.dataset.id);if(message)showToast(message.originalText||'This message has no text transcript.');}
  }catch(error){console.error(error);showToast(error.message||'Something went wrong.');}
});
for(const audioEvent of ['play','pause','ended'])root.addEventListener(audioEvent,event=>{
  if(!(event.target instanceof HTMLAudioElement))return;
  const player=event.target.closest('.message-audio, .voice-message-focus');
  player?.classList.toggle('audio-playing',audioEvent==='play');
},true);
root.addEventListener('error',event=>{
  const audio=event.target;
  if(!(audio instanceof HTMLAudioElement)||!audio.closest('.message-audio, .received-audio-block'))return;
  const panel=audio.closest('.message-audio, .received-audio-block');
  const status=panel.querySelector('.audio-playback-status');
  const retry=panel.querySelector('[data-action="retry-audio"]');
  const codes={1:'सुनना बीच में रुक गया। फिर कोशिश करें।',2:'रिकॉर्डिंग नहीं मिल सकी। इंटरनेट जाँचकर फिर कोशिश करें।',3:'इस ब्राउज़र में रिकॉर्डिंग खुल नहीं सकी। Chrome में फिर कोशिश करें।',4:'यह रिकॉर्डिंग फ़ॉर्मैट इस ब्राउज़र में नहीं चलता। Chrome में फिर कोशिश करें।'};
  if(status){status.textContent=codes[audio.error?.code]||'रिकॉर्डिंग नहीं चल सकी। फिर कोशिश करें या दूसरे उपकरण पर खोलें।';status.hidden=false;}
  if(retry)retry.hidden=false;
  console.error('Parivaar Awaaz audio playback error',{code:audio.error?.code||0,message:audio.error?.message||'unknown',networkState:audio.networkState,readyState:audio.readyState,source:audio.currentSrc});
},true);
for(const audioEvent of ['loadedmetadata','canplay'])root.addEventListener(audioEvent,event=>{
  const audio=event.target;
  if(!(audio instanceof HTMLAudioElement))return;
  const panel=audio.closest('.message-audio, .received-audio-block');
  const status=panel?.querySelector('.audio-playback-status');
  const retry=panel?.querySelector('[data-action="retry-audio"]');
  if(status){status.hidden=true;status.textContent='';}
  if(retry)retry.hidden=true;
},true);
root.addEventListener('input',event=>{
  if(event.target.id==='conversation-search'){state.searchQuery=event.target.value;const start=event.target.selectionStart;render();const replacement=document.getElementById('conversation-search');replacement?.focus();replacement?.setSelectionRange(start,start);}
  if(event.target.id==='family-text'&&state.activeConversationId)state.draftByConversation[draftKey(state.profile.id,state.activeConversationId)]=event.target.value;
});
root.addEventListener('change',async event=>{
  try{
    if(event.target.id==='profile-picker'){
      if(['starting','recording','stopping','review'].includes(state.voiceState)){event.target.value=state.profile.id;showToast('Send or discard this voice note before switching profiles.');return;}
      sessionStorage.setItem('parivaar-profile',event.target.value);stopSpeaking();state.profile=state.profiles.find(item=>item.id===event.target.value);state.activeContactId=null;state.activeConversationId=null;state.pollSnapshot='';await loadWorkspace();if(activeContact())await selectContact(activeContact().id);
    }
    if(event.target.id==='profile-photo')await uploadProfilePhoto(event.target.files?.[0]);
  }catch(error){showToast(error.message);}
});
root.addEventListener('submit',async event=>{
  event.preventDefault();const form=event.target;
  try{
    if(form.id==='family-composer'){const input=form.querySelector('textarea');const value=input.value.trim();if(!value)return;await sendText(value);}
    else if(form.id==='profile-settings-form'){
      const data=new FormData(form);const preferences={preferredLanguage:data.get('preferredLanguage'),preferredScript:data.get('preferredScript'),speechLanguage:data.get('speechLanguage'),speechRate:Number(data.get('speechRate')),simplifyIncoming:data.get('simplifyIncoming')==='on',experience:data.get('experience')};
      state.profile=await api.updateProfile(state.profile.id,{displayName:data.get('displayName'),preferences});await loadWorkspace();state.settingsOpen=true;render();showToast('Preferences saved');
    }else if(form.matches('[data-contact-form]')){const data=new FormData(form);await api.updateContact(form.dataset.contactForm,state.profile.id,{displayName:data.get('displayName')});await loadWorkspace();state.settingsOpen=true;render();showToast('Contact name saved');}
    else if(form.id==='add-contact-form'){const data=new FormData(form);await api.createContact(state.profile.id,{profileId:data.get('profileId')});await loadWorkspace();state.settingsOpen=true;render();showToast('Contact added');}
    else if(form.id==='create-profile-form'){const data=new FormData(form);const profile=await api.createProfile({displayName:data.get('displayName')});await api.createContact(state.profile.id,{profileId:profile.id});state.profiles=await api.profiles();await loadWorkspace();state.settingsOpen=true;render();showToast('Profile created and added as a contact');}
  }catch(error){showToast(error.message||'Could not save changes.');}
});
root.addEventListener('click',event=>{if(event.target.matches('.settings-backdrop')){state.settingsOpen=false;render();}});
window.addEventListener('beforeunload',()=>{stopSpeaking();clearRecordingTimers();releaseCapture();revokeAudio(state.currentAudio);clearInterval(pollTimer);});
console.info('Parivaar Awaaz capabilities:',speechSupport());
bootstrap();

const brandIcon='<svg viewBox="0 0 48 48" fill="none" aria-hidden="true"><rect x="1.5" y="1.5" width="45" height="45" rx="15" fill="#E8832A"></rect><path d="M11 16.5c0-3.6 2.9-6.5 6.5-6.5h13c3.6 0 6.5 2.9 6.5 6.5v8c0 3.6-2.9 6.5-6.5 6.5H21l-7 5v-6.8a6.5 6.5 0 0 1-3-5.5v-7.2Z" fill="#FFF4E2"></path><path d="M18 20v4M22 17v10M26 19v6M30 21v2" stroke="#1F9D4D" stroke-width="2.2" stroke-linecap="round"></path></svg>';
const settingsIcon='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3"></circle><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1-1.8 1.8-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.5v.2h-2.6v-.2a1.7 1.7 0 0 0-1-1.5 1.7 1.7 0 0 0-1.9.3l-.1.1-1.8-1.8.1-.1A1.7 1.7 0 0 0 8 15a1.7 1.7 0 0 0-1.5-1H6.3v-2.6h.2A1.7 1.7 0 0 0 8 10a1.7 1.7 0 0 0-.3-1.9l-.1-.1 1.8-1.8.1.1a1.7 1.7 0 0 0 1.9.3 1.7 1.7 0 0 0 1-1.5v-.2H15v.2a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.9-.3l.1-.1 1.8 1.8-.1.1a1.7 1.7 0 0 0-.3 1.9 1.7 1.7 0 0 0 1.5 1h.2v2.6h-.2a1.7 1.7 0 0 0-1.5 1Z"></path></svg>';
