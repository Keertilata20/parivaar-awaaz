import { contacts, contactById } from './data/contacts.js';
import { initialMessages } from './data/messages.js';
import { renderFamily } from './components/familyView.js';
import { renderMother } from './components/motherView.js';
import { adaptMessage } from './services/rewrite.js';
import { speak, stopSpeaking, beginCapture, endCapture, cancelCapture, releaseCapture, speechSupport } from './services/speech.js';

const root = document.getElementById('app');
const state = {
  mode:'family', activeContactId:'amit', selectedMessageId:'m1', messages:initialMessages.map(m=>({...m})),
  voiceState:'idle', isSpeaking:false, speechToken:0, transcript:'', recordingSeconds:0, currentAudio:null, recognitionError:'', toast:'',
};
let toastTimer = null, recordingTimer = null, recordingLimitTimer = null;
const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

function toast(message) {
  state.toast = message;
  render();
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { state.toast=''; render(); }, 2400);
}
function getMessage(id) { return state.messages.find(m => m.id === id); }
function render() {
  const body = state.mode === 'family' ? renderFamily(state) : renderMother(state);
  root.innerHTML = `<div class="app-shell">
    <header class="topbar"><div class="brand"><div class="brand-mark">✳</div><div><div class="brand-name">Parivaar Awaaz</div><div class="brand-tag">Communication without barriers.</div></div></div>
    <nav class="mode-switch" aria-label="Experience preview"><button class="${state.mode==='family'?'active':''}" data-action="switch-mode" data-mode="family">Standard</button><button class="${state.mode==='mother'?'active':''}" data-action="switch-mode" data-mode="mother">Voice-first</button></nav></header>
    <main class="stage">${body}</main>
    <div class="demo-tools"><button data-action="demo-incoming">＋ Simulate incoming message</button><button data-action="demo-reply">♫ Simulate voice reply</button><button data-action="reset-demo">↺ Reset demo</button></div>
    <div class="demo-note">Prototype preview · Both experiences use the same conversations.</div>
  </div>${state.toast?`<div class="toast" role="status">${escapeHtml(state.toast)}</div>`:''}`;
}

async function addIncoming(contactId, original, adapted = '') {
  const contact = contactById(contactId);
  const fallback = adapted || '';
  const result = await adaptMessage(original, fallback);
  const message = {
    id:'msg-'+Date.now(), contactId, direction:'incoming', original,
    adapted:result.text, adaptationSource:result.source, approximate:result.approximate,
    time:new Date().toLocaleTimeString('en-IN',{hour:'2-digit',minute:'2-digit'}), unread:true, status:'received'
  };
  state.messages.push(message);
  state.activeContactId = contactId;
  state.selectedMessageId = message.id;
  state.mode = 'mother';
  render();
  const spokenText = `${contact.spokenName} का संदेश आया है। ${message.adapted || message.original}`;
  const speechResult = await readAloud(spokenText);
  if (!speechResult.ok && !['no-voice','failed','interrupted','cancelled'].includes(speechResult.status)) {
    toast('संदेश सुनने के लिए “संदेश सुनें” दबाएँ।');
  }
  return message;
}

async function readAloud(text) {
  if (['recording','starting','stopping'].includes(state.voiceState)) return { ok:false, reason:'recording' };
  const token = ++state.speechToken;
  state.isSpeaking = true;
  render();
  const result = await speak(text);
  console.info('Parivaar Awaaz TTS result:', { status:result.status || 'unknown', reason:result.reason || null, voice:result.voice || null });
  if (token === state.speechToken) {
    state.isSpeaking = false;
    render();
  }
  if (token !== state.speechToken) return result;
  if (result.status === 'no-voice') toast('इस ब्राउज़र में हिंदी आवाज़ उपलब्ध नहीं है।');
  else if (result.status === 'failed') toast('हिंदी आवाज़ नहीं चल सकी। कृपया फिर कोशिश करें।');
  else if (!result.ok && !['interrupted','cancelled'].includes(result.status || result.reason)) toast('आवाज़ नहीं चल सकी। कृपया फिर कोशिश करें।');
  return result;
}

function clearRecordingTimers() {
  clearInterval(recordingTimer);
  clearTimeout(recordingLimitTimer);
  recordingTimer = null;
  recordingLimitTimer = null;
}

function revokeAudio(url) {
  if (url?.startsWith('blob:')) URL.revokeObjectURL(url);
}

function makeDemoAudio() {
  // A short generated tone is used only for the simulated voice-note control.
  const sampleRate = 8000, duration = 0.35, samples = Math.floor(sampleRate*duration);
  const buffer = new ArrayBuffer(44 + samples*2), view = new DataView(buffer);
  const write = (offset, text) => [...text].forEach((ch,i)=>view.setUint8(offset+i,ch.charCodeAt(0)));
  write(0,'RIFF'); view.setUint32(4,36+samples*2,true); write(8,'WAVE'); write(12,'fmt ');
  view.setUint32(16,16,true); view.setUint16(20,1,true); view.setUint16(22,1,true);
  view.setUint32(24,sampleRate,true); view.setUint32(28,sampleRate*2,true); view.setUint16(32,2,true); view.setUint16(34,16,true);
  write(36,'data'); view.setUint32(40,samples*2,true);
  for(let i=0;i<samples;i++) view.setInt16(44+i*2,Math.sin(2*Math.PI*440*i/sampleRate)*1200*Math.sin(Math.PI*i/samples),true);
  return new Blob([buffer],{type:'audio/wav'});
}

async function startRecording() {
  if (state.voiceState === 'recording') return stopRecording();
  if (['starting','stopping'].includes(state.voiceState) || state.isSpeaking) return;
  stopSpeaking();
  state.voiceState='starting'; state.transcript=''; state.recordingSeconds=0; state.recognitionError=''; render();
  try {
    // Finish the spoken cue before opening the microphone so speech and capture never overlap.
    await speak('बोलिए।');
    await beginCapture({
      onTranscript:text => { state.transcript=text; render(); },
      onRecognitionError:error => { state.recognitionError=error; render(); },
    });
    state.voiceState='recording'; render();
    recordingTimer=setInterval(()=>{state.recordingSeconds++; render();},1000);
    recordingLimitTimer=setTimeout(()=>stopRecording(),60000);
  } catch (error) {
    await releaseCapture();
    state.voiceState='idle'; render();
    const denied = error.name==='NotAllowedError' || error.name==='PermissionDeniedError';
    toast(error.message==='MIC_UNAVAILABLE'?'इस ब्राउज़र में माइक उपलब्ध नहीं है।':denied?'माइक की अनुमति नहीं मिली।':'माइक चालू नहीं हो सका। फिर कोशिश करें।');
  }
}

async function stopRecording() {
  if (state.voiceState !== 'recording') return;
  clearRecordingTimers();
  state.voiceState='stopping'; render();
  const result = await endCapture();
  revokeAudio(state.currentAudio);
  state.currentAudio = result.blob ? URL.createObjectURL(result.blob) : null;
  state.transcript = result.text || state.transcript || '';
  if (!result.blob) state.recognitionError ||= 'empty-recording';
  state.voiceState='review';
  render();
  if (state.transcript) await readAloud(`आपने कहा: ${state.transcript}। क्या मैं भेज दूँ?`);
  else await readAloud(result.blob ? 'आपकी आवाज़ सुरक्षित है। क्या मैं सिर्फ़ आवाज़ भेज दूँ?' : 'रिकॉर्डिंग सुरक्षित नहीं हो सकी। कृपया फिर बोलें।');
}

function confirmSend() {
  const original = state.currentAudio;
  if (!original) {
    toast('आवाज़ सुरक्षित नहीं है। कृपया फिर से रिकॉर्ड करें।');
    return;
  }
  const voiceOnly = !state.transcript.trim();
  const msg = {
    id:'reply-'+Date.now(), contactId:state.activeContactId, direction:'outgoing',
    original:'', adapted:voiceOnly?'':state.transcript, approximate:!voiceOnly,
    voice:true, audioUrl:original, durationSeconds:state.recordingSeconds || null, time:new Date().toLocaleTimeString('en-IN',{hour:'2-digit',minute:'2-digit'}), status:'sent'
  };
  state.messages.push(msg);
  state.voiceState='idle'; state.transcript=''; state.currentAudio=null; state.recordingSeconds=0;
  state.recognitionError='';
  render();
  readAloud(voiceOnly?'आपकी आवाज़ भेज दी।':'भेज दिया।');
  toast('Reply added to the conversation');
}

function simulateReply() {
  revokeAudio(state.currentAudio);
  state.mode='mother';
  const latest = [...state.messages].reverse().find(m=>m.direction==='incoming');
  if (latest) { state.activeContactId=latest.contactId; state.selectedMessageId=latest.id; }
  state.transcript='कल आना, हम इंतज़ार करेंगे।';
  state.currentAudio=URL.createObjectURL(makeDemoAudio());
  state.voiceState='review';
  render();
  readAloud('आपने कहा: कल आना, हम इंतज़ार करेंगे। क्या मैं भेज दूँ?');
}

async function resetDemo() {
  stopSpeaking();
  clearRecordingTimers();
  await cancelCapture();
  state.messages.forEach(message=>revokeAudio(message.audioUrl));
  revokeAudio(state.currentAudio);
  state.mode='family'; state.activeContactId='amit'; state.selectedMessageId='m1';
  state.messages=initialMessages.map(m=>({...m})); state.voiceState='idle'; state.isSpeaking=false; state.speechToken++; state.transcript=''; state.currentAudio=null; state.recordingSeconds=0; state.recognitionError='';
  render(); toast('Demo reset');
}

root.addEventListener('click', async event => {
  const button=event.target.closest('[data-action]'); if(!button) return;
  const action=button.dataset.action;
  if(action==='switch-mode') {
    state.mode=button.dataset.mode;
    if(state.mode==='mother') {
      const unread=state.messages.find(m=>m.direction==='incoming'&&m.unread);
      if(unread) { state.selectedMessageId=unread.id; state.activeContactId=unread.contactId; unread.unread=false; }
    }
    render();
    if(state.mode==='mother') {
      const message=getMessage(state.selectedMessageId);
      if(message?.direction==='incoming') await readAloud(`${contactById(message.contactId).spokenName} का संदेश आया है। ${message.adapted || message.original}`);
    }
  }
  if(action==='select-contact') { state.activeContactId=button.dataset.id; render(); }
  if(action==='demo-incoming') {
    const demos=[
      ['amit','Mummy kal evening tak pahunch jaunga, genuinely tension mat lo ❤️','मम्मी, कल शाम तक पहुँच जाऊँगा। सच में, चिंता मत करो।'],
      ['priya','Mummy medicine ka parcel book kar diya hai. Tracking link aa jayega.','मम्मी, दवा का पार्सल भेज दिया है। उसकी जानकारी फ़ोन पर आ जाएगी।'],
      ['sunil','Aaj office mein meeting hai, raat 8 baje call karunga.','आज दफ़्तर में बैठक है। रात 8 बजे फ़ोन करूँगा।'],
    ];
    const d=demos[Math.floor(Math.random()*demos.length)];
    await addIncoming(d[0],d[1],d[2]);
  }
  if(action==='demo-reply') simulateReply();
  if(action==='reset-demo') resetDemo();
  if(action==='read-message') {
    const message=getMessage(state.selectedMessageId);
    if(message) await readAloud(`${contactById(message.contactId).spokenName} का संदेश। ${message.adapted||message.original}`);
  }
  if(action==='toggle-record') startRecording();
  if(action==='confirm-send') confirmSend();
  if(action==='cancel-recording') {
    clearRecordingTimers();
    await cancelCapture();
    revokeAudio(state.currentAudio);
    state.currentAudio=null; state.transcript=''; state.recordingSeconds=0; state.recognitionError=''; state.voiceState='idle'; render();
    return;
  }
  if(action==='discard-reply') { revokeAudio(state.currentAudio); state.voiceState='idle'; state.transcript=''; state.currentAudio=null; state.recognitionError=''; render(); readAloud('ठीक है। फिर से बोलिए।'); }
  if(action==='play-audio') {
    const message=getMessage(button.dataset.id);
    if(message?.audioUrl) {
      stopSpeaking();
      new Audio(message.audioUrl).play().catch(()=>toast('रिकॉर्ड की गई आवाज़ नहीं चल सकी।'));
    }
  }
  if(action==='simulate-voice') simulateReply();
});

root.addEventListener('submit', async event => {
  if(event.target.id!=='family-composer') return;
  event.preventDefault();
  const input=document.getElementById('family-text');
  const text=input.value.trim(); if(!text) return;
  input.value='';
  const active=state.activeContactId;
  // Family messages are incoming from the mother's point of view.
  await addIncoming(active,text);
});

const support=speechSupport();
window.addEventListener('beforeunload',()=>{stopSpeaking(); clearRecordingTimers(); releaseCapture();});
render();
console.info('Parivaar Awaaz capabilities:',support);
