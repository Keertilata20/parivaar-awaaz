import { api } from '../services/api.js';
import { transliterateDevanagari } from '../services/rewrite.js';

const esc=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const avatar=(profile,name,className='avatar')=>profile?.avatarMediaId?`<img class="${className}" src="${api.mediaUrl(profile.avatarMediaId)}" alt="">`:`<span class="${className} avatar-monogram" style="--person-hue:${Array.from(String(name||'?')).reduce((sum,char)=>sum+char.charCodeAt(0),0)%360}" aria-hidden="true">${esc(Array.from(String(name||'?').trim())[0]||'?')}</span>`;
const wave=()=>`<span class="voice-wave" aria-hidden="true">${Array.from({length:19},(_,i)=>`<i style="--wave:${((i*7)%5)+1}"></i>`).join('')}</span>`;
const micIcon='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="2.5" width="6" height="12" rx="3"></rect><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3.5M8.5 21.5h7"></path></svg>';
function conversationFor(contact,conversations,profileId){
  return conversations.find(item=>item.participantIds.includes(profileId)&&item.participantIds.includes(contact.profileId));
}

function currentMessageText(message,profile){
  if(message.senderId===profile.id)return message.transcription?.text||message.originalText||'';
  if(profile.preferences?.preferredLanguage==='original'||!profile.preferences?.simplifyIncoming)return message.originalText||'';
  const adaptation=message.adaptations?.[profile.id];
  if(!adaptation?.text)return message.originalText||'';
  return profile.preferences?.preferredScript==='Latin'&&adaptation.script!=='Latin'?transliterateDevanagari(adaptation.text):adaptation.text;
}

function contactItem(contact,latest,unread,active){
  const preview=latest?(latest.attachments?.some(item=>item.kind==='voice')?'Voice note':latest.originalText||latest.transcription?.text||'Message'):'Start a conversation';
  return `<button class="voice-person ${active?'selected':''}" data-action="select-contact" data-id="${esc(contact.id)}" aria-current="${active?'page':'false'}">${avatar(contact.profile,contact.displayName)}<span><strong>${esc(contact.displayName)}</strong><small>${esc(preview)}</small></span>${unread?`<i aria-label="${unread} unread">${unread>9?'9+':unread}</i>`:''}</button>`;
}

export function renderMother(props){
  const contact=props.contacts.find(item=>item.id===props.activeContactId);
  const contacts=props.contacts.map(item=>{
    const conversation=conversationFor(item,props.conversations,props.profileId);
    const messages=props.messages.filter(message=>message.conversationId===conversation?.id).sort((a,b)=>a.createdAt.localeCompare(b.createdAt));
    return {contact:item,latest:messages.at(-1),unread:messages.filter(message=>message.recipientId===props.profileId&&!message.delivery?.[props.profileId]?.readAt).length};
  });
  const activeConversation=props.messages.filter(message=>message.conversationId===props.activeConversationId).sort((a,b)=>a.createdAt.localeCompare(b.createdAt));
  const latestUnreadIncoming=[...activeConversation].reverse().find(message=>message.recipientId===props.profileId&&!message.delivery?.[props.profileId]?.readAt);
  const latest=latestUnreadIncoming||activeConversation.at(-1);
  const text=latest?currentMessageText(latest,props.profile):'';
  const incoming=latest&&latest.senderId!==props.profileId;
  const voice=latest?.attachments?.find(item=>item.kind==='voice');
  const delivery=latest?.delivery?.[latest.recipientId]?.status||'sent';
  const deliveryLabel=delivery==='read'?'देख लिया':delivery==='delivered'?'पहुंच गया':'भेजा गया';
  const unread=activeConversation.filter(message=>message.recipientId===props.profileId&&!message.delivery?.[props.profileId]?.readAt).length;
  const people=contacts.map(item=>contactItem(item.contact,item.latest,item.unread,item.contact.id===contact?.id)).join('');

  const reply=props.voiceState==='recording'?`<div class="voice-capture" role="status"><div class="capture-top"><span class="capture-live"><i></i> सुन रहा हूँ</span><strong data-recording-clock>${props.recordingSeconds} सेकंड</strong></div>${wave()}<p class="capture-transcript" data-live-transcript>${props.transcript?String(props.transcript).replace(/[&<>]/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;'}[char])):'आप बोलिए…'}</p><small class="capture-note" data-capture-note ${props.recognitionError?'':'hidden'}>लिखावट नहीं मिली। आपकी आवाज़ सुरक्षित रहेगी।</small><div class="capture-actions"><button class="text-btn" data-action="cancel-recording">रद्द करें</button><button class="stop-voice" data-action="toggle-record" aria-label="रिकॉर्डिंग रोकें"><span>■</span><b>रोकें</b></button></div></div>`
    :props.voiceState==='starting'?`<div class="voice-capture starting-capture" role="status"><span class="capture-live"><i></i> माइक चालू हो रहा है</span><button class="text-btn" data-action="cancel-recording">रद्द करें</button></div>`
    :props.voiceState==='review'?`<div class="voice-review"><div class="review-heading"><span class="review-mark">${micIcon}</span><div><span class="eyebrow">YOUR REPLY</span><h3>सुनकर ठीक कर लें</h3></div></div>${props.currentAudioUrl?`<audio controls preload="metadata" src="${props.currentAudioUrl}"></audio>`:''}<p class="review-transcript">${props.transcript?String(props.transcript).replace(/[&<>]/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;'}[char])):props.recognitionError?'लिखावट उपलब्ध नहीं है। आप सिर्फ़ आवाज़ भेज सकते हैं।':'आपकी आवाज़ संदेश का मुख्य हिस्सा है। लिखावट अनुमानित है।'}</p><div class="review-actions"><button class="text-btn" data-action="discard-reply" ${props.sendingVoice?'disabled':''}>फिर से बोलें</button><button class="voice-send" data-action="confirm-send" ${props.sendingVoice?'disabled':''}>${props.sendingVoice?'भेज रहे हैं…':'हाँ, भेजें'}</button></div></div>`
    :`<div class="voice-reply-idle"><div class="mic-orbit"><span class="mic-orbit-ring"></span><button class="voice-mic" data-action="toggle-record" aria-label="जवाब बोलकर रिकॉर्ड करें">${micIcon}</button></div><div class="voice-reply-copy"><span class="reply-kicker">अपनी आवाज़ में जवाब</span><strong>बोलना शुरू करें</strong><span class="reply-help">रिकॉर्डिंग रोकने के लिए माइक फिर दबाएँ</span></div><span class="reply-arrow" aria-hidden="true">↗</span></div>`;

  return `<section class="voice-first-layout">
    <aside class="voice-people"><div class="voice-people-heading"><span class="eyebrow">YOUR PEOPLE</span><h2>अपने लोग</h2><p>बातचीत चुनें</p></div><nav aria-label="Conversations">${people||'<p class="voice-no-people">पहले एक संपर्क जोड़ें।</p>'}</nav><button class="voice-manage" data-action="open-settings">लोग और प्रोफ़ाइल सँभालें <span>↗</span></button></aside>
    <main class="voice-main">
      <div class="voice-mobile-people" aria-label="Choose a conversation">${people}</div>
      ${contact?`<header class="voice-contact-head">${avatar(contact.profile,contact.displayName)}<div><span class="eyebrow">आपकी बातचीत</span><h1>${String(contact.displayName).replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]))}</h1><small>${unread?`${unread} नए संदेश`:'आपके अपने'}</small></div><button class="icon-button" data-action="open-settings" aria-label="Profile and preferences">${personIcon}</button></header>`:''}
      <div class="voice-reading-area">${latest?`<article class="voice-message-focus ${incoming?'incoming-focus':'outgoing-focus'}"><div class="voice-sender">${avatar(incoming?contact?.profile:props.profile,incoming?contact?.displayName:props.profile.displayName)}<div><span>${incoming?`${esc(contact?.displayName||'आपके अपने')} की ओर से`:'आपका जवाब'}</span><small>${incoming?'आपके लिए संदेश':deliveryLabel}</small></div><time>${new Intl.DateTimeFormat('en-IN',{hour:'2-digit',minute:'2-digit'}).format(new Date(latest.createdAt))}</time></div>
        <div class="voice-copy"><span class="message-kind">${incoming?'आपके लिए संदेश':'संदेश'}</span><p lang="hi">${String(text|| (voice?'आवाज़ संदेश':'')).replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]))}</p></div>
        <div class="voice-visual-wave" aria-hidden="true">${wave()}</div>
        ${voice?`<div class="received-audio-block"><div class="audio-message-head"><span class="audio-wave" aria-hidden="true">${wave()}</span><span><strong>मूल आवाज़</strong><small>पूरा संदेश सुनें</small></span></div><audio class="received-audio" controls playsinline preload="metadata" src="${api.mediaUrl(voice.mediaId)}"></audio><p class="audio-playback-status" role="status" hidden></p><button class="audio-retry" type="button" data-action="retry-audio" hidden>फिर से सुनें</button></div>${latest.transcription?.text?`<div class="transcript-note">${String(latest.transcription.text).replace(/[&<>]/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;'}[char]))}<small>अनुमानित लिखावट · मूल आवाज़ ऊपर</small></div>`:''}`:''}
        ${incoming&&latest.adaptations?.[props.profileId]?.text?`<details class="voice-original"><summary>मूल संदेश देखें</summary><p>${String(latest.originalText||'').replace(/[&<>]/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;'}[char]))}</p></details>`:''}
        ${incoming&&text?`<button class="listen-control ${props.isSpeaking?'speaking':''}" data-action="read-message" data-id="${esc(latest.id)}"><span class="listen-mark">${props.isSpeaking?wave():playIcon}</span><span>${props.isSpeaking?'सुन रहे हैं…':'संदेश सुनें'}</span><span class="listen-duration">${props.isSpeaking?'':'Hindi · आवाज़'}</span></button>`:''}
      </article>`:`<div class="voice-empty"><span class="empty-symbol">${conversationIcon}</span><h2>अभी कोई संदेश नहीं</h2><p>पहला संदेश आने पर वह यहीं दिखाई देगा।</p></div>`}</div>
      <section class="voice-reply-area" aria-label="Reply by voice">${reply}</section>
    </main>
  </section>`;
}

const personIcon='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="8" r="3.5"></circle><path d="M4.8 20c.9-3.5 3.4-5.2 7.2-5.2s6.3 1.7 7.2 5.2"></path></svg>';
const playIcon='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 6 9 6-9 6z"></path></svg>';
const conversationIcon='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 11.4a7.5 7.5 0 0 1-7.5 7.5H7l-3.5 2v-5A7.5 7.5 0 1 1 20 11.4Z"></path></svg>';
