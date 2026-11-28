import { api } from '../services/api.js';
import { transliterateDevanagari } from '../services/rewrite.js';
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const photo=profile=>profile?.avatarMediaId?api.mediaUrl(profile.avatarMediaId):'/assets/avatar-fallback.svg';
const messageText=(message,profile)=>{
  if(message.senderId===profile.id)return message.originalText||message.transcription?.text||'';
  if(profile.preferences?.preferredLanguage==='original'||!profile.preferences?.simplifyIncoming)return message.originalText||'';
  const adaptation=message.adaptations?.[profile.id];
  if(!adaptation?.text)return message.originalText||'';
  return profile.preferences?.preferredScript==='Latin'&&adaptation.script!=='Latin'?transliterateDevanagari(adaptation.text):adaptation.text;
};
const timeText=value=>new Intl.DateTimeFormat('en-IN',{hour:'2-digit',minute:'2-digit'}).format(new Date(value));

export function renderFamily({profile,contacts,messages,activeContactId,activeConversationId,profileId,searchQuery,voiceState,transcript,recordingSeconds,currentAudioUrl,recognitionError,sendingVoice}){
  const active=contacts.find(contact=>contact.id===activeContactId);
  const conversationMessages=messages.filter(message=>message.conversationId===activeConversationId).sort((a,b)=>a.createdAt.localeCompare(b.createdAt));
  const contactRows=contacts.filter(contact=>{
    const text=`${contact.displayName} ${contact.profile?.displayName||''} ${messages.filter(message=>message.conversationId===contact.conversationId).at(-1)?.originalText||''}`.toLowerCase();
    return text.includes((searchQuery||'').toLowerCase());
  }).map(contact=>{
    const items=messages.filter(message=>message.conversationId===contact.conversationId).sort((a,b)=>a.createdAt.localeCompare(b.createdAt));
    const latest=items.at(-1);const unread=items.filter(message=>message.recipientId===profileId&&!message.delivery?.[profileId]?.readAt).length;
    const preview=latest?(latest.attachments?.some(item=>item.kind==='voice')?'Voice message':latest.originalText||latest.transcription?.text||'Message'):'Start a conversation';
    return `<button class="thread ${contact.id===activeContactId?'selected':''}" data-action="select-contact" data-id="${esc(contact.id)}"><img class="avatar" src="${photo(contact.profile)}" alt=""><span class="thread-copy"><span class="thread-top"><span class="thread-name">${esc(contact.displayName)}</span><span class="thread-time">${latest?timeText(latest.createdAt):''}</span></span><span class="thread-preview">${esc(preview)}</span></span>${unread?`<span class="unread-count">${unread}</span>`:''}</button>`;
  }).join('');
  const rows=conversationMessages.map(message=>{
    const mine=message.senderId===profileId;const voice=message.attachments?.find(item=>item.kind==='voice');const image=message.attachments?.find(item=>item.kind==='photo');
    const content=voice?`<div class="voice-message"><audio controls preload="metadata" src="${api.mediaUrl(voice.mediaId)}"></audio><span class="voice-label">Original voice recording</span></div>${message.transcription?.text?`<div class="voice-transcript">${esc(message.transcription.text)} <small>Approximate transcript</small></div>`:''}`
      :image?`<img class="message-image" src="${api.mediaUrl(image.mediaId)}" alt="Shared image">`
    :`<div class="bubble-text">${esc(messageText(message,profile))}</div>${!mine&&message.adaptations?.[profileId]?`<details class="original-message"><summary>Original message</summary><p>${esc(message.originalText)}</p></details>`:''}`;
    const delivery=mine?message.delivery?.[message.recipientId]?.status||'sent':'';
    return `<article class="message-row ${mine?'mine':''}">${!mine?`<img class="message-avatar" src="${photo(active?.profile)}" alt="">`:''}<div class="message-stack"><div class="bubble ${mine?'bubble-mine':''}">${content}</div><div class="bubble-time">${timeText(message.createdAt)} ${mine?`· ${delivery==='read'?'Seen':delivery==='delivered'?'Delivered':'Sent'}`:''}</div></div></article>`;
  }).join('');
  const composer=voiceState==='recording'?`<div class="recording-strip"><span class="recording-dot"></span><strong>Recording</strong><span>${recordingSeconds}s / 60s</span><button type="button" class="secondary-btn" data-action="cancel-recording">Cancel</button><button type="button" class="primary-btn" data-action="toggle-record">Stop</button></div>`
    :voiceState==='starting'?`<div class="recording-strip"><strong>Starting microphone…</strong><button type="button" class="secondary-btn" data-action="cancel-recording">Cancel</button></div>`
    :voiceState==='review'?`<div class="recording-review"><div><strong>Voice note preview</strong><span>${recognitionError?'Transcript unavailable; audio is ready to send.':'Transcript is approximate.'}</span></div>${currentAudioUrl?`<audio controls src="${currentAudioUrl}"></audio>`:''}${transcript?`<p>${esc(transcript)}</p>`:''}<div class="review-actions"><button class="secondary-btn" data-action="discard-reply" ${sendingVoice?'disabled':''}>Discard</button><button class="primary-btn" data-action="confirm-send" ${sendingVoice?'disabled':''}>${sendingVoice?'Sending…':'Send voice'}</button></div></div>`
    :`<form class="composer-wrap" id="family-composer"><textarea id="family-text" rows="1" placeholder="Write a message…" aria-label="Message"></textarea><button type="button" class="attach" data-action="toggle-record" aria-label="Record a voice message">${micIcon}</button><button class="send-button" type="submit" aria-label="Send message">↑</button></form>`;
  return `<section class="messenger-layout standard-layout">
    <aside class="family-rail"><div class="rail-head"><div class="eyebrow">Your conversations</div><div class="rail-title">Messages</div><label class="search-field"><span>⌕</span><input id="conversation-search" value="${esc(searchQuery||'')}" placeholder="Search conversations" aria-label="Search conversations"></label></div><div class="thread-list">${contactRows||'<div class="empty-list">No matching conversations.</div>'}</div><button class="add-contact-shortcut" data-action="open-settings">＋ Manage contacts</button></aside>
    <main class="conversation">${active?`<header class="conversation-head"><img class="avatar" src="${photo(active.profile)}" alt=""><div class="conversation-identity"><strong>${esc(active.displayName)}</strong><span>Conversation · ${esc(active.profile?.displayName||'')}</span></div><button class="secondary-btn" data-action="open-settings">Profile & preferences</button></header><div class="messages" id="message-list">${rows||'<div class="conversation-empty"><div class="empty-symbol">✳</div><h2>Start a conversation</h2><p>Send a message in your own words. The recipient can read or listen in their preferred language.</p></div>'}</div><div class="composer-area"><p class="composer-hint">Text and voice messages are delivered to this contact.</p>${composer}</div>`:'<div class="conversation-empty"><div class="empty-symbol">✳</div><h2>Choose a conversation</h2><p>Add a profile to your contacts to begin messaging.</p><button class="primary-btn" data-action="open-settings">Manage contacts</button></div>'}</main>
  </section>`;
}

const micIcon='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="2.5" width="6" height="12" rx="3"></rect><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3.5M8.5 21.5h7"></path></svg>';
