import { contacts, contactById } from '../data/contacts.js';
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const wave = '<span class="fake-wave">' + Array.from({length:24},(_,i)=>`<i style="--h:${5+(i*7%16)}px"></i>`).join('') + '</span>';

export function renderFamily({ messages, activeContactId }) {
  const active = contactById(activeContactId);
  const threads = contacts.map(contact => {
    const items = messages.filter(m => m.contactId === contact.id);
    const latest = items[items.length-1];
    const unread = items.filter(m => m.direction === 'incoming' && m.unread).length;
    const preview = latest?.direction === 'outgoing' ? (latest.voice ? 'Voice message' : latest.adapted) : (latest?.original || 'Start a conversation');
    return `<button class="thread ${contact.id===activeContactId?'selected':''}" data-action="select-contact" data-id="${contact.id}">
      <img class="avatar" src="${contact.image}" onerror="this.onerror=null;this.src='/assets/avatar-fallback.svg'" alt="${contact.name}">
      <span class="thread-copy"><span class="thread-top"><span class="thread-name">${contact.name}</span><span class="thread-time">${latest?.time || ''}</span></span><span class="thread-preview">${esc(preview)}</span></span>
      ${unread?`<span class="unread-count">${unread}</span>`:''}
    </button>`;
  }).join('');
  const conversation = messages.filter(m => m.contactId === activeContactId).map(message => {
    // Direction is stored from Mother's perspective; invert it for the family-side UI.
    const mine = message.direction === 'incoming';
    const duration = message.durationSeconds ? `${Math.floor(message.durationSeconds/60)}:${String(message.durationSeconds%60).padStart(2,'0')}` : 'Voice';
    const body = message.voice ? `<div class="voice-bubble"><button class="voice-play" data-action="play-audio" data-id="${message.id}">▶</button>${wave}<span>${duration}</span></div><div class="voice-caption">Original voice · ${message.adapted ? 'Approximate text attached' : 'Voice only'}</div>${message.adapted?`<div class="voice-transcript">${esc(message.adapted)}</div>`:''}` : esc(mine ? message.original : message.adapted);
    return `<div class="message-row ${mine?'mine':''}">${!mine?`<img class="avatar" src="${active.image}" onerror="this.onerror=null;this.src='/assets/avatar-fallback.svg'" alt="">`:''}<div><div class="bubble">${body}</div><div class="bubble-time">${message.time || 'Now'} ${mine?'· ✓✓':''}</div></div></div>`;
  }).join('');
  return `<section class="family-layout">
    <aside class="family-rail">
      <div class="rail-head"><div class="eyebrow">Your conversations</div><div class="rail-title">Messages</div><div class="rail-sub">Stay connected, in every language.</div></div>
      <div class="search-box">⌕ &nbsp; Search conversations</div>
      <div class="thread-list">${threads}</div>
      <div class="rail-footer"><div class="self-avatar">☺</div><div><strong>Your account</strong><span>Connected to Parivaar Awaaz</span></div></div>
    </aside>
    <main class="conversation">
      <header class="conversation-head"><img class="avatar" src="${active.image}" onerror="this.onerror=null;this.src='/assets/avatar-fallback.svg'" alt=""><div><strong>${active.name}</strong><div class="online">● Conversation</div></div><div class="head-actions"><button class="icon-btn" aria-label="Voice call">⌕</button><button class="icon-btn" aria-label="More options">···</button></div></header>
      <div class="messages"><div class="day-label">Today</div>${conversation || '<div class="day-label">Say hello to start a conversation.</div>'}</div>
      <form class="composer-wrap" id="family-composer"><div class="composer-hint">Write naturally. The message will be adapted to the recipient's language.</div><div class="composer"><button type="button" class="attach" data-action="simulate-voice" aria-label="Simulate voice message">♫</button><textarea id="family-text" rows="1" placeholder="Write a message…"></textarea><button type="submit" aria-label="Send message">↑</button></div></form>
    </main>
  </section>`;
}
