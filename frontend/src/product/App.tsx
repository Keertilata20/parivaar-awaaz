import { useCallback, useEffect, useRef, useState } from 'react';
import { api, Contact, Message, Profile, Workspace } from './api';
import { Avatar, ConversationList } from './ConversationList';
import { Conversation } from './Conversation';
import { Onboarding } from './Onboarding';
import { PairDialog, SettingsDialog } from './Dialogs';
import { Tutorial } from './Tutorial';
import { useVoiceCapture } from './useVoiceCapture';
import { speak } from '../services/speech.js';
import { HINDI_TTS_UNAVAILABLE_MESSAGE } from '../services/speech-voices.mjs';
import { adaptMessage, transliterateDevanagari } from '../services/rewrite.js';

export function App(){
  const [profiles,setProfiles]=useState<Profile[]>([]),[workspace,setWorkspace]=useState<Workspace|null>(null),[profileId,setProfileId]=useState(()=>localStorage.getItem('parivaar-profile')||''),[activeId,setActiveId]=useState<string|null>(null),[mode,setMode]=useState<'standard'|'voice-first'>('voice-first'),[mobileChat,setMobileChat]=useState(false),[pairOpen,setPairOpen]=useState(false),[settings,setSettings]=useState(false),[contactSettings,setContactSettings]=useState(false),[tutorialOpen,setTutorialOpen]=useState(false),[busy,setBusy]=useState(false),[toast,setToast]=useState(''),[error,setError]=useState('');
  const capture=useVoiceCapture(),profile=workspace?.profile||null,contacts=workspace?.contacts||[],messages=workspace?.messages||[];
  const contact=contacts.find(item=>item.id===activeId)||contacts[0]||null;
  const pendingUpload=useRef<{id:string;media?:{id:string;mimeType:string;size:number}}|null>(null);
  const previousMessageIds=useRef<Set<string>|null>(null);
  const adaptationChecks=useRef(new Set<string>()),adapting=useRef(false);
  const toastTimer=useRef<number|undefined>(undefined);
  const notify=useCallback((message:string)=>{setToast(message);window.clearTimeout(toastTimer.current);toastTimer.current=window.setTimeout(()=>setToast(''),3600);},[]);

  const refreshProfiles=useCallback(async()=>{setProfiles(await api.profiles());},[]);
  const refresh=useCallback(async(id=profileId)=>{if(!id)return;try{const data=await api.workspace(id);setWorkspace(data);setProfiles(data.profiles);if(!data.profile.preferences.experience)setMode('voice-first');else setMode(data.profile.preferences.experience);if(!activeId||!data.contacts.some(item=>item.id===activeId))setActiveId(data.contacts[0]?.id||null);setError('');}catch(e){setError((e as Error).message);}},[activeId,profileId]);
  useEffect(()=>{void refreshProfiles().then(()=>{const saved=localStorage.getItem('parivaar-profile');if(saved){setProfileId(saved);}}).catch(e=>setError((e as Error).message));},[refreshProfiles]);
  useEffect(()=>{if(profileId)void refresh(profileId);},[profileId]);
  useEffect(()=>{if(!profileId)return;const interval=window.setInterval(()=>void refresh(profileId),2500);return()=>window.clearInterval(interval);},[profileId,refresh]);

  useEffect(()=>{
    if(!workspace||workspace.profile.preferences.preferredLanguage==='original'||!workspace.profile.preferences.simplifyIncoming||adapting.current)return;
    const selectedConversation=workspace.conversations.find(item=>item.participantIds.includes(workspace.profile.id)&&item.participantIds.includes(contacts.find(c=>c.id===activeId)?.profileId||''));
    if(!selectedConversation)return;
    const pending=messages.filter(message=>message.conversationId===selectedConversation.id&&message.recipientId===workspace.profile.id&&message.originalText&&!message.adaptations?.[workspace.profile.id]&&!adaptationChecks.current.has(message.id));
    if(!pending.length)return;
    adapting.current=true;
    void (async()=>{let changed=false;for(const message of pending){adaptationChecks.current.add(message.id);try{const result=await adaptMessage(message.originalText);if(result.text){await api.saveAdaptation(message.id,workspace.profile.id,{...result,language:'hi',script:'Devanagari',approximate:result.approximate});changed=true;}}catch(e){console.warn('Message adaptation is unavailable',(e as Error).message);}}adapting.current=false;if(changed)await refresh(workspace.profile.id);})();
  },[workspace,messages,refresh,activeId]);

  useEffect(()=>{
    if(!workspace)return;
    const current=new Set(messages.map(message=>message.id));
    if(previousMessageIds.current){
      const added=messages.filter(message=>!previousMessageIds.current!.has(message.id)&&message.recipientId===workspace.profile.id);
      for(const message of added){
        const selectedConversation=workspace.conversations.find(item=>item.participantIds.includes(workspace.profile.id)&&item.participantIds.includes(contacts.find(c=>c.id===activeId)?.profileId||''));
        void (message.conversationId===selectedConversation?.id?api.markRead(message.id,workspace.profile.id):api.markDelivered(message.id,workspace.profile.id)).catch(()=>{});
        if(mode==='voice-first'){
          const sender=workspace.contacts.find(item=>item.profileId===message.senderId)?.displayName||'आपके अपने';
          const transcript=message.transcription?.text;
          if(message.originalText)void listenMessage(message);
          else void speak(transcript?`${sender} का संदेश। ${transcript}`:`${sender} ने आवाज़ भेजी है।`,{lang:workspace.profile.preferences.speechLanguage,rate:workspace.profile.preferences.speechRate}).then(result=>{if(result.status==='no-voice')notify(HINDI_TTS_UNAVAILABLE_MESSAGE);else if(result.status==='failed')notify('हिन्दी आवाज़ नहीं चल सकी। मूल रिकॉर्डिंग नीचे सुनें।');}).catch(()=>{});
        }
      }
    }
    previousMessageIds.current=current;
  },[messages,workspace,mode]);

  useEffect(()=>{const container=document.querySelector('.messages-area');if(container)container.scrollTop=container.scrollHeight;},[messages.length,activeId,mode]);

  async function created(next:Profile){await refreshProfiles();localStorage.setItem('parivaar-profile',next.id);setProfileId(next.id);setWorkspace(null);setActiveId(null);previousMessageIds.current=null;}
  async function switchProfile(next:string){if(capture.recording||capture.preview||busy){notify('पहले रिकॉर्डिंग भेजें या हटाएँ, फिर प्रोफ़ाइल बदलें।');return;}if(next==='__new'){setWorkspace(null);setProfileId('new');return;}localStorage.setItem('parivaar-profile',next);setWorkspace(null);setActiveId(null);setProfileId(next);previousMessageIds.current=null;}
  async function selectContact(id:string){if(capture.recording||capture.preview||busy){notify('पहले आवाज़ भेजें या हटाएँ, फिर बातचीत बदलें।');return;}setActiveId(id);setMobileChat(true);if(profile){try{const conversation=await api.ensureConversation(profile.id,id);for(const message of messages.filter(item=>item.conversationId===conversation.id&&item.recipientId===profile.id&&item.delivery?.[profile.id]?.status!=='read'))await api.markRead(message.id,profile.id);await refresh(profile.id);}catch(e){notify((e as Error).message);}}}
  async function addContact(){if(profile)await refresh(profile.id);await refreshProfiles();setPairOpen(true);}
  async function sendText(text:string){if(!profile||!contact)return;setBusy(true);try{const conversation=await api.ensureConversation(profile.id,contact.id);await api.sendMessage({conversationId:conversation.id,senderId:profile.id,originalText:text});await refresh(profile.id);}catch(e){notify(`संदेश नहीं भेजा गया। ${(e as Error).message}`);throw e;}finally{setBusy(false);}}
  async function sendVoice(){if(!profile||!contact||!capture.blob)return;setBusy(true);try{if(!pendingUpload.current)pendingUpload.current={id:crypto.randomUUID()};const staged=pendingUpload.current;if(!staged.media)staged.media=await api.upload(capture.blob,staged.id);const conversation=await api.ensureConversation(profile.id,contact.id);await api.sendMessage({clientMessageId:staged.id,conversationId:conversation.id,senderId:profile.id,originalText:'',attachment:{uploadId:staged.id,mediaId:staged.media.id,kind:'voice',mimeType:staged.media.mimeType||capture.blob.type,size:staged.media.size||capture.blob.size},transcription:capture.transcript.trim()?{text:capture.transcript.trim(),approximate:true}:null});pendingUpload.current=null;await capture.discard();await refresh(profile.id);notify('आपका संदेश पहुँच गया।');}catch(e){notify(`आवाज़ नहीं भेजी गई। ${(e as Error).message} फिर कोशिश करें।`);}finally{setBusy(false);}}
  async function changeMode(next:'standard'|'voice-first'){setMode(next);if(profile)try{await api.updateProfile(profile.id,{preferences:{experience:next}});await refresh(profile.id);}catch(e){notify((e as Error).message);}}
  async function saveSettings(_next:Profile,_updatedContact?:Contact){await refreshProfiles();if(profile)await refresh(profile.id);setSettings(false);setContactSettings(false);}
  async function listenMessage(message:Message){if(!profile)return;const useAdaptation=profile.preferences.preferredLanguage!=='original'&&profile.preferences.simplifyIncoming;const saved=useAdaptation?message.adaptations?.[profile.id]?.text:'';let spoken=saved||message.originalText;try{if(useAdaptation&&!saved&&message.originalText){const adapted=await adaptMessage(message.originalText);if(adapted.text){spoken=adapted.text;await api.saveAdaptation(message.id,profile.id,{...adapted,language:'hi',script:'Devanagari',approximate:adapted.approximate});await refresh(profile.id);}}if(profile.preferences.preferredScript==='Latin'&&/[ऀ-ॿ]/.test(spoken))spoken=transliterateDevanagari(spoken);const result=await speak(spoken,{lang:profile.preferences.speechLanguage,rate:profile.preferences.speechRate});if(result.status==='no-voice')notify(HINDI_TTS_UNAVAILABLE_MESSAGE);else if(result.status==='failed')notify('हिन्दी आवाज़ नहीं चल सकी। Text-to-speech सेटिंग जाँचें।');}catch(e){notify((e as Error).message);}}
  async function discardVoice(){const id=pendingUpload.current?.id;await capture.discard();pendingUpload.current=null;if(id)void api.discardUpload(id).catch(()=>{});}
  if(tutorialOpen)return <Tutorial onClose={()=>setTutorialOpen(false)}/>;
  if(!profileId&&profiles.length===0)return <Onboarding onCreated={created} onTutorial={()=>setTutorialOpen(true)}/>;
  if(!profileId&&profiles.length>0)return <div className="welcome-page"><div className="welcome-orbit"><span className="brand-symbol">◖))</span></div><p className="eyebrow">PARIVAAR AAWAAZ</p><h1>आपकी आवाज़,<br/><em>आपकी पहचान।</em></h1><p className="welcome-copy">इस ब्राउज़र में आपकी पहचान सहेजी हुई नहीं है। अपनी प्रोफ़ाइल चुनें या नई बनाएँ।</p><label className="profile-select-label">मौजूदा परिवार सदस्य<select value="" onChange={event=>void switchProfile(event.target.value)}><option value="">नाम चुनें…</option>{profiles.map(item=><option key={item.id} value={item.id}>{item.displayName}</option>)}</select></label><button className="button primary wide" onClick={()=>setProfileId('new')}>नई प्रोफ़ाइल बनाएँ</button><button className="tutorial-entry" onClick={()=>setTutorialOpen(true)}>ऐप का तरीका देखें <span>↗</span></button><p className="privacy-note">यह प्रोटोटाइप साझा प्रोफ़ाइल कोड इस्तेमाल करता है, सुरक्षित साइन-इन नहीं।</p></div>;
  if(profileId==='new')return <Onboarding onCreated={created} onTutorial={()=>setTutorialOpen(true)}/>;
  if(error&&!workspace)return <main className="welcome-page"><p className="eyebrow">जुड़ने में दिक़्क़त</p><h1>फिर कोशिश करें</h1><p className="welcome-copy">{error}</p><button className="button primary" onClick={()=>void refresh(profileId)}>दोबारा खोलें</button><button className="text-action" onClick={()=>{localStorage.removeItem('parivaar-profile');setProfileId('');}}>दूसरी प्रोफ़ाइल चुनें</button></main>;
  if(!workspace)return <main className="loading-screen"><span className="loading-wave">〰</span><p>आपकी बातचीत खुल रही है…</p></main>;
  const activeProfile=workspace.profile;
  return <div className={`app-frame ${mode==='voice-first'?'mode-voice':'mode-standard'}`}>
    <header className="topbar"><a className="brand" href="#home" aria-label="Parivaar Awaaz"><span className="brand-icon">◖))</span><span><strong>Parivaar Awaaz</strong><small>Communication without barriers.</small></span></a><div className="topbar-actions"><button className="help-trigger" onClick={()=>setTutorialOpen(true)}>सहायता</button><label className="identity-picker"><Avatar profile={activeProfile} name={activeProfile.displayName}/><select aria-label="प्रोफ़ाइल चुनें" value={activeProfile.id} onChange={event=>void switchProfile(event.target.value)}>{profiles.map(item=><option key={item.id} value={item.id}>{item.displayName}</option>)}<option value="__new">＋ नई प्रोफ़ाइल</option></select></label><div className="mode-switch" aria-label="अनुभव चुनें"><button className={mode==='voice-first'?'active':''} onClick={()=>void changeMode('voice-first')}>आवाज़ पहले</button><button className={mode==='standard'?'active':''} onClick={()=>void changeMode('standard')}>संदेश</button></div><button className="settings-trigger" onClick={()=>setSettings(true)}>पसंद <span>⚙</span></button></div></header>
    {error&&<div className="offline-banner" role="status"><span>कनेक्शन रुक गया। आपके संदेश और रिकॉर्डिंग सुरक्षित हैं।</span><button onClick={()=>void refresh(activeProfile.id)}>फिर कोशिश करें</button></div>}
    <main className={`workspace ${mobileChat?'mobile-chat':''}`}><ConversationList contacts={contacts} messages={messages} profile={activeProfile} activeId={contact?.id||null} onSelect={id=>void selectContact(id)} onAdd={()=>void addContact()}/>{contact?<Conversation key={contact.id} profile={activeProfile} contact={contact} messages={messages.filter(message=>{const convo=workspace.conversations.find(item=>item.participantIds.includes(activeProfile.id)&&item.participantIds.includes(contact.profileId));return message.conversationId===convo?.id;})} mode={mode} mobile={mobileChat} onBack={()=>setMobileChat(false)} onOpenSettings={()=>setContactSettings(true)} onText={sendText} onVoice={sendVoice} onListen={message=>void listenMessage(message)} capture={{...capture,discard:discardVoice}} busy={busy}/>:<section className="conversation-panel empty-panel"><span className="empty-wave">〰</span><h2>आपकी अगली बातचीत यहीं शुरू होगी</h2><p>परिवार कोड के ज़रिए किसी अपने को जोड़ें।</p><button className="button primary" onClick={()=>void addContact()}>परिवार जोड़ें ↗</button></section>}</main>
    <footer className="app-footer"><span>आपकी आवाज़ ही आपका संदेश है।</span><span>·</span><span>एक बातचीत, दो तरीके</span></footer>
    {toast&&<div className="toast" role="status">{toast}</div>}
    {pairOpen&&<PairDialog profile={activeProfile} profiles={profiles} onClose={()=>setPairOpen(false)} onAdded={async()=>{await refreshProfiles();await refresh(activeProfile.id);}}/>}
    {settings&&<SettingsDialog profile={activeProfile} onClose={()=>setSettings(false)} onSave={saveSettings} onTutorial={()=>{setSettings(false);setTutorialOpen(true);}}/>}
    {contactSettings&&<SettingsDialog profile={activeProfile} contact={contact||undefined} onClose={()=>setContactSettings(false)} onSave={saveSettings} onTutorial={()=>{setContactSettings(false);setTutorialOpen(true);}}/>}
  </div>;
}
