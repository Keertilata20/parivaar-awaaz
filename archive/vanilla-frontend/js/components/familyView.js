import { api } from '../services/api.js';
import { transliterateDevanagari } from '../services/rewrite.js';

const esc=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const avatar=(profile,name,className='avatar')=>profile?.avatarMediaId?`<img class="${className}" src="${api.mediaUrl(profile.avatarMediaId)}" alt="">`:`<span class="${className} avatar-monogram" style="--person-hue:${Array.from(String(name||'?')).reduce((sum,char)=>sum+char.charCodeAt(0),0)%360}" aria-hidden="true">${esc(Array.from(String(name||'?').trim())[0]||'?')}</span>`;
const time=value=>new Intl.DateTimeFormat('en-IN',{hour:'2-digit',minute:'2-digit'}).format(new Date(value));
const initials=name=>Array.from(String(name||'?').trim()).slice(0,1).join('').toUpperCase();

function conversationFor(contact,conversations,profileId){
  return conversations.find(item=>item.participantIds.includes(profileId)&&item.participantIds.includes(contact.profileId));
}

function presentedText(message,profile){
  if(message.senderId===profile.id)return message.originalText||message.transcription?.text||'';
  if(profile.preferences?.preferredLanguage==='original'||!profile.preferences?.simplifyIncoming)return message.originalText||'';
  const adaptation=message.adaptations?.[profile.id];
  if(!adaptation?.text)return message.originalText||'';
  return profile.preferences?.preferredScript==='Latin'&&adaptation.script!=='Latin'?transliterateDevanagari(adaptation.text):adaptation.text;
}

function voiceWave(){return `<span class="voice-wave" aria-hidden="true">${Array.from({length:13},(_,i)=>`<i style="--wave:${(i%4)+1}"></i>`).join('')}</span>`;}

export function renderFamily({profile,contacts,conversations,messages,activeContactId,activeConversationId,profileId,searchQuery,draftText,mobileView,voiceState,transcript,recordingSeconds,currentAudioUrl,recognitionError,sendingVoice}){
  const active=contacts.find(contact=>contact.id===activeContactId);
  const visibleContacts=contacts.map(contact=>{
    const conversation=conversationFor(contact,conversations,profileId);
    const items=messages.filter(message=>message.conversationId===conversation?.id).sort((a,b)=>a.createdAt.localeCompare(b.createdAt));
    const latest=items.at(-1);
    const unread=items.filter(message=>message.recipientId===profileId&&!message.delivery?.[profileId]?.readAt).length;
    const preview=latest?(latest.attachments?.some(item=>item.kind==='voice')?'Voice message':latest.originalText||latest.transcription?.text||'Message'):'Start a conversation';
    return {contact,conversation,latest,unread,preview};
  }).filter(item=>`${item.contact.displayName} ${item.contact.profile?.displayName||''} ${item.preview}`.toLowerCase().includes((searchQuery||'').toLowerCase()));

  const contactRows=visibleContacts.map(({contact,latest,unread,preview})=>`<button class="thread ${contact.id===activeContactId?'selected':''}" data-action="select-contact" data-id="${esc(contact.id)}" aria-current="${contact.id===activeContactId?'page':'false'}">
    <span class="thread-avatar-wrap">${avatar(contact.profile,contact.displayName)}</span>
    <span class="thread-copy"><span class="thread-top"><span class="thread-name">${esc(contact.displayName)}</span><span class="thread-time">${latest?time(latest.createdAt):''}</span></span><span class="thread-preview">${esc(preview)}</span></span>
    ${unread?`<span class="unread-count" aria-label="${unread} unread messages">${unread>9?'9+':unread}</span>`:''}
  </button>`).join('');

  const conversationMessages=messages.filter(message=>message.conversationId===activeConversationId).sort((a,b)=>a.createdAt.localeCompare(b.createdAt));
  const rows=conversationMessages.map(message=>{
    const mine=message.senderId===profileId;
    const voice=message.attachments?.find(item=>item.kind==='voice');
    const image=message.attachments?.find(item=>item.kind==='photo');
    const adaptation=message.adaptations?.[profileId];
    const transcript=message.transcription?.text;
    const content=voice?`<div class="message-audio"><div class="audio-message-head"><span class="audio-wave" aria-hidden="true">${voiceWave()}</span><span><strong>Voice note</strong><small>Original recording</small></span></div><audio controls playsinline preload="metadata" src="${api.mediaUrl(voice.mediaId)}"></audio><p class="audio-playback-status" role="status" hidden></p><button class="audio-retry" type="button" data-action="retry-audio" hidden>Try playback again</button>${transcript?`<p class="voice-transcript">${esc(transcript)} <small>Approximate transcript</small></p>`:''}</div>`
      :image?`<img class="message-image" src="${api.mediaUrl(image.mediaId)}" alt="Shared photo">`
      :`<div class="bubble-text">${esc(presentedText(message,profile))}</div>${!mine&&adaptation?.text?`<details class="original-message"><summary>See original message</summary><p>${esc(message.originalText)}</p></details>`:''}`;
    const delivery=message.delivery?.[message.recipientId]?.status||'sent';
    return `<article class="message-row ${mine?'mine':'theirs'}"><div class="message-stack">
      <div class="bubble ${mine?'bubble-mine':'bubble-theirs'}">${!mine?avatar(active?.profile,active?.displayName,'message-avatar'):''}<div class="bubble-content">${content}</div></div>
      <div class="bubble-meta"><time datetime="${esc(message.createdAt)}">${time(message.createdAt)}</time>${mine?`<span class="delivery-status status-${delivery}">${delivery==='read'?'Seen':delivery==='delivered'?'Delivered':'Sent'} <span aria-hidden="true">${delivery==='read'?'✓✓':'✓'}</span></span>`:message.originalText&&!voice?`<button class="message-replay" data-action="replay-message" data-id="${esc(message.id)}" aria-label="Listen to adapted message">${playIcon}</button>`:''}</div>
    </div></article>`;
  }).join('');

  const composer=voiceState==='recording'?`<div class="recording-strip" role="status"><span class="recording-dot"></span><div class="recording-copy"><strong>Recording your reply</strong><span data-recording-clock>${recordingSeconds}s · up to 60s</span></div>${voiceWave()}<button class="text-btn" type="button" data-action="cancel-recording">Cancel</button><button class="primary-btn stop-recording" type="button" data-action="toggle-record" aria-label="Stop recording">Stop</button></div>`
    :voiceState==='starting'?`<div class="recording-strip" role="status"><span class="recording-dot starting"></span><div class="recording-copy"><strong>Starting microphone</strong><span>Please wait…</span></div><button class="text-btn" type="button" data-action="cancel-recording">Cancel</button></div>`
    :voiceState==='review'?`<div class="recording-review"><div class="review-audio-head"><span class="review-icon">${micIcon}</span><div><strong>Voice note ready</strong><span>${recognitionError?'Audio is ready. No transcript was available.':'Your transcript is approximate.'}</span></div></div>${currentAudioUrl?`<audio controls preload="metadata" src="${currentAudioUrl}"></audio>`:''}${transcript?`<p class="review-transcript">${esc(transcript)}</p>`:`<p class="review-transcript voice-only-note">You can send the recording without a transcript.</p>`}<div class="review-actions"><button class="text-btn" data-action="discard-reply" ${sendingVoice?'disabled':''}>Record again</button><button class="primary-btn" data-action="confirm-send" ${sendingVoice?'disabled':''}>${sendingVoice?'Sending…':'Send voice'}</button></div></div>`
    :`<form class="composer-wrap" id="family-composer"><textarea id="family-text" rows="1" placeholder="Write a message…" aria-label="Message to ${esc(active?.displayName||'contact')}">${esc(draftText||'')}</textarea><button type="button" class="record-button" data-action="toggle-record" aria-label="Record a voice message">${micIcon}<span>Voice</span></button><button class="send-button" type="submit" aria-label="Send message">${sendIcon}</button></form>`;

  return `<section class="messenger-layout standard-layout ${mobileView==='list'?'mobile-list':'mobile-chat'}">
    <aside class="family-rail" aria-label="Conversations">
      <div class="rail-head"><div class="rail-title-line"><div><span class="eyebrow">YOUR PEOPLE</span><h1>Conversations</h1></div><button class="icon-button manage-shortcut" data-action="open-settings" aria-label="Manage contacts">${plusIcon}</button></div>
        <label class="search-field"><span aria-hidden="true">${searchIcon}</span><input id="conversation-search" value="${esc(searchQuery||'')}" placeholder="Search people or messages" aria-label="Search conversations"></label>
      </div>
      <div class="thread-list">${contactRows||`<div class="empty-list"><span class="empty-list-mark">${searchIcon}</span><strong>No conversations found</strong><span>Try another name or message.</span></div>`}</div>
      <button class="add-contact-shortcut" data-action="open-settings">${plusIcon}<span>Add or manage people</span></button>
    </aside>
    <main class="conversation" aria-label="Active conversation">
      ${active?`<header class="conversation-head"><button class="mobile-back" data-action="back-to-conversations" aria-label="Back to conversations">${backIcon}</button>${avatar(active.profile,active.displayName)}<div class="conversation-identity"><strong>${esc(active.displayName)}</strong><span>Conversation with ${esc(active.profile?.displayName||active.displayName)}</span></div><button class="secondary-btn profile-action" data-action="open-settings">${profileIcon}<span>Profile</span></button></header>
      <div class="messages" id="message-list" aria-live="polite">${rows||`<div class="conversation-empty"><span class="empty-symbol">${chatIcon}</span><h2>Say hello to ${esc(active.displayName)}</h2><p>Your messages and voice notes will be kept together here.</p></div>`}</div>
      <div class="composer-area"><div class="composer-caption"><span>Message ${esc(active.displayName)}</span><span>Text or voice, your choice</span></div>${composer}</div>`
      :`<div class="conversation-empty"><span class="empty-symbol">${chatIcon}</span><h2>Choose someone to message</h2><p>Your conversations will appear here.</p><button class="primary-btn" data-action="open-settings">Add a contact</button></div>`}
    </main>
  </section>`;
}

const micIcon='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="2.5" width="6" height="12" rx="3"></rect><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3.5M8.5 21.5h7"></path></svg>';
const playIcon='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 6 9 6-9 6z"></path></svg>';
const sendIcon='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 12 20 4l-5 16-3-7-8-1Z"></path><path d="m12 13 4-4"></path></svg>';
const searchIcon='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="10.8" cy="10.8" r="6.8"></circle><path d="m16 16 5 5"></path></svg>';
const plusIcon='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"></path></svg>';
const profileIcon='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="8" r="3.5"></circle><path d="M4.8 20c.9-3.5 3.4-5.2 7.2-5.2s6.3 1.7 7.2 5.2"></path></svg>';
const backIcon='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 18-6-6 6-6"></path></svg>';
const chatIcon='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 11.4a7.5 7.5 0 0 1-7.5 7.5H7l-3.5 2v-5A7.5 7.5 0 1 1 20 11.4Z"></path><path d="M8 11.5h.01M12 11.5h.01M16 11.5h.01"></path></svg>';
