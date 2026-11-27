import { contactById, contacts } from '../data/contacts.js';
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const micIcon = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="2.5" width="6" height="12" rx="3"></rect><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3.5M8.5 21.5h7"></path></svg>';
const bars = '<span class="sound-bars"><i></i><i></i><i></i><i></i><i></i><i></i><i></i></span>';

export function renderMother({ messages, activeContactId, voiceState, isSpeaking, transcript, recordingSeconds, recognitionError, selectedMessageId }) {
  const unread = messages.filter(m => m.direction==='incoming' && m.unread);
  const selected = messages.find(m => m.id === selectedMessageId) || unread[0] || [...messages].reverse().find(m=>m.direction==='incoming');
  const contact = selected ? contactById(selected.contactId) : contactById(activeContactId);
  const isRecording = voiceState === 'recording';
  const isReview = voiceState === 'review';
  const noMessage = !selected;
  let central = '';
  if (noMessage) {
    central = `<div class="mother-empty"><img class="empty-portrait" src="${contacts[0].image}" alt="Family"><h2>सब कुशल-मंगल?</h2><p>नया संदेश आने पर हम आपको बताएँगे।</p></div>`;
  } else {
    central = `<article class="incoming-card">
      <div class="sender-line"><div class="sender-photo-wrap"><img class="sender-photo" src="${contact.image}" onerror="this.onerror=null;this.src='/assets/avatar-fallback.svg'" alt=""><span class="sender-unread"></span></div><div class="sender-meta"><strong>${contact.spokenName}</strong><span>का संदेश · ${selected.time || 'अभी'}</span></div></div>
      <hr class="message-divider">
      <div class="message-kicker">आपके लिए संदेश</div>
      <div class="hindi-message">${selected.adapted ? esc(selected.adapted) : 'यह संदेश अभी सरल हिंदी में नहीं बदला जा सका। मूल संदेश सुनने के लिए नीचे दबाएँ।'}</div>
      ${selected.adapted && selected.original ? `<details class="original-message"><summary>मूल संदेश देखें</summary><p>${esc(selected.original)}</p></details>` : ''}
      <button class="listen-control ${isSpeaking?'speaking':''}" data-action="read-message">${bars}<span>${selected.adapted ? 'संदेश सुनें' : 'मूल संदेश सुनें'}</span><span>↗</span></button>
    </article>`;
  }
  if (isReview) {
    central += `<section class="review-card"><div class="review-label">आपकी बात · अनुमानित लिखावट</div><div class="review-text">${esc(transcript || 'लिखावट उपलब्ध नहीं है।')}</div>${recognitionError?'<div class="recognition-note">लिखावट नहीं मिल सकी। आपकी मूल आवाज़ फिर भी भेजी जा सकती है।</div>':''}<div class="review-audio">◉ &nbsp; आपकी मूल आवाज़ साथ भेजी जाएगी</div><div class="review-actions"><button class="yes" data-action="confirm-send">✓ &nbsp; हाँ</button><button class="no" data-action="discard-reply">✕ &nbsp; नहीं</button></div></section>`;
  }
  const caption = isRecording ? 'रिकॉर्ड हो रहा है · रोकने के लिए दबाएँ' : voiceState==='starting' ? 'माइक चालू हो रहा है…' : isReview ? 'जवाब सुनकर ठीक करें' : 'बोलकर जवाब दें';
  return `<section class="mother-stage"><div class="mother-device" lang="hi">
    <div class="device-top"><div class="device-notch"></div></div>
    <header class="mother-header"><div class="mother-brand">परिवार आवाज़</div><div class="mother-status"><span class="status-dot"></span> जुड़ा हुआ</div></header>
    <div class="mother-scroll"><div class="welcome-line"><div class="small">परिवार आवाज़ · आपके अपने यहीं हैं</div><h1>${noMessage?'अपने लोगों से जुड़े रहें।':'आपके लिए एक संदेश है।'}</h1></div>${central}</div>
    <div class="mic-area">${!isReview?`<button class="mic-button ${isRecording?'recording':''}" ${voiceState==='starting'||isSpeaking?'disabled':''} data-action="toggle-record" aria-label="${isRecording?'रिकॉर्डिंग रोकें':'जवाब बोलें'}">${micIcon}</button>`:''}${isRecording?'<button class="cancel-recording" data-action="cancel-recording">रिकॉर्डिंग रद्द करें</button>':''}<div class="mic-caption">${caption}</div><div class="recording-caption">${isRecording?`● ${recordingSeconds}s · अधिकतम 60 सेकंड`:''}</div></div>
  </div></section>`;
}
