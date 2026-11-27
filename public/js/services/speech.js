let activeRecognition = null;
let activeStream = null;
let activeRecorder = null;
let activeUtterance = null;
let activeSpeechFinish = null;
let speechTimer = null;
let speechRequestId = 0;
let speechVoices = [];
let voiceLoadAttempted = false;
let voiceListReady = false;
let chunks = [];
let transcriptText = '';

const synthesis = () => window.speechSynthesis;

function refreshVoices() {
  speechVoices = synthesis()?.getVoices?.() || [];
  return speechVoices;
}

if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
  refreshVoices();
  const onVoicesChanged = () => { voiceListReady = true; refreshVoices(); };
  if (window.speechSynthesis.addEventListener) window.speechSynthesis.addEventListener('voiceschanged', onVoicesChanged);
  else window.speechSynthesis.onvoiceschanged = onVoicesChanged;
}

function hindiVoice() {
  const voices = refreshVoices();
  return voices.find(voice => voice.lang?.toLowerCase() === 'hi-in')
    || voices.find(voice => voice.lang?.toLowerCase().startsWith('hi-'))
    || null;
}

function waitForHindiVoice(timeoutMs = 900) {
  if (hindiVoice()) return Promise.resolve(true);
  if (voiceListReady || voiceLoadAttempted) return Promise.resolve(false);
  const engine = synthesis();
  if (!engine) return Promise.resolve(false);
  return new Promise(resolve => {
    let settled = false;
    const finish = available => {
      if (settled) return;
      settled = true;
      voiceLoadAttempted = true;
      clearTimeout(timer);
      engine.removeEventListener?.('voiceschanged', onChanged);
      if (engine.onvoiceschanged === onChanged) engine.onvoiceschanged = null;
      resolve(available);
    };
    const onChanged = () => {
      voiceListReady = true;
      refreshVoices();
      finish(Boolean(hindiVoice()));
    };
    const timer = setTimeout(() => finish(Boolean(hindiVoice())), timeoutMs);
    if (engine.addEventListener) engine.addEventListener('voiceschanged', onChanged);
    else engine.onvoiceschanged = onChanged;
  });
}

function finishSpeech(result, utterance) {
  if (!utterance || utterance !== activeUtterance) return;
  clearTimeout(speechTimer);
  speechTimer = null;
  const finish = activeSpeechFinish;
  activeSpeechFinish = null;
  activeUtterance = null;
  finish?.(result);
}

export function speechSupport() {
  return {
    tts: typeof window !== 'undefined' && 'speechSynthesis' in window,
    hindiVoice: Boolean(hindiVoice()),
    recognition: typeof window !== 'undefined' && !!(window.SpeechRecognition || window.webkitSpeechRecognition),
    recording: typeof navigator !== 'undefined' && !!(navigator.mediaDevices?.getUserMedia && window.MediaRecorder),
  };
}

/**
 * Speak one utterance at a time. A later request intentionally replaces the
 * current one, while callers receive a settled result even when it is canceled.
 */
export async function speak(text, { lang = 'hi-IN', rate = 0.88 } = {}) {
  if (!synthesis() || !text?.trim()) return Promise.resolve({ ok:false, reason:'unsupported' });

  const requestId = ++speechRequestId;
  const engine = synthesis();
  if (activeUtterance) {
    const previous = activeUtterance;
    engine.cancel();
    finishSpeech({ ok:false, reason:'interrupted' }, previous);
  }

  if (lang.toLowerCase() === 'hi-in' && !hindiVoice()) await waitForHindiVoice();
  if (requestId !== speechRequestId) return { ok:false, reason:'interrupted' };

  const utterance = new SpeechSynthesisUtterance(text.trim());
  const voice = lang.toLowerCase() === 'hi-in' ? hindiVoice() : null;
  utterance.lang = lang;
  utterance.rate = rate;
  if (voice) utterance.voice = voice;

  return new Promise(resolve => {
    activeUtterance = utterance;
    activeSpeechFinish = resolve;
    utterance.onend = () => finishSpeech({ ok:true, voice:voice?.name || null }, utterance);
    utterance.onerror = event => finishSpeech({ ok:false, reason:event.error || 'speech-error', voice:voice?.name || null }, utterance);
    const timeoutMs = Math.min(45000, Math.max(12000, Math.ceil(text.length * 260 / rate)));
    speechTimer = setTimeout(() => {
      if (activeUtterance !== utterance) return;
      engine.cancel();
      finishSpeech({ ok:false, reason:'timeout', voice:voice?.name || null }, utterance);
    }, timeoutMs);
    try {
      engine.speak(utterance);
    } catch (error) {
      finishSpeech({ ok:false, reason:error.name || 'speech-error', voice:voice?.name || null }, utterance);
    }
  });
}

export function stopSpeaking() {
  speechRequestId++;
  if (activeUtterance) {
    const current = activeUtterance;
    synthesis()?.cancel();
    finishSpeech({ ok:false, reason:'cancelled' }, current);
  }
}

function stopTracks() {
  activeStream?.getTracks().forEach(track => track.stop());
  activeStream = null;
}

function stopRecognition() {
  const recognition = activeRecognition;
  activeRecognition = null;
  try { recognition?.stop(); } catch (_) {}
}

function clearCapture() {
  stopTracks();
  activeRecorder = null;
  chunks = [];
  transcriptText = '';
}

export async function beginCapture({ onTranscript = () => {}, onRecognitionError = () => {} } = {}) {
  if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) throw new Error('MIC_UNAVAILABLE');
  if (activeRecorder || activeStream) throw new Error('CAPTURE_ALREADY_ACTIVE');

  activeStream = await navigator.mediaDevices.getUserMedia({ audio:true });
  chunks = [];
  transcriptText = '';

  try {
    activeRecorder = new MediaRecorder(activeStream);
    activeRecorder.ondataavailable = event => { if (event.data?.size) chunks.push(event.data); };
    activeRecorder.start(250);
  } catch (error) {
    clearCapture();
    throw error;
  }

  const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (Recognition) {
    try {
      const recognition = new Recognition();
      activeRecognition = recognition;
      recognition.lang = 'hi-IN';
      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.onresult = event => {
        let transcript = '';
        for (let i = 0; i < event.results.length; i++) transcript += `${event.results[i][0].transcript} `;
        transcriptText = transcript.trim();
        onTranscript(transcriptText);
      };
      recognition.onerror = event => {
        if (event.error !== 'aborted') onRecognitionError(event.error || 'recognition-error');
      };
      recognition.start();
    } catch (error) {
      activeRecognition = null;
      onRecognitionError(error.name || 'recognition-unavailable');
    }
  } else {
    onRecognitionError('recognition-unavailable');
  }
}

export function endCapture() {
  return new Promise(resolve => {
    const recorder = activeRecorder;
    if (!recorder) return resolve({ blob:null, text:transcriptText });
    stopRecognition();

    let settled = false;
    const complete = () => {
      if (settled) return;
      settled = true;
      const type = recorder.mimeType || chunks[0]?.type || 'audio/webm';
      const blob = chunks.length ? new Blob(chunks, { type }) : null;
      const text = transcriptText;
      clearCapture();
      resolve({ blob, text });
    };
    recorder.addEventListener('stop', complete, { once:true });
    recorder.addEventListener('error', complete, { once:true });
    if (recorder.state !== 'inactive') recorder.stop();
    else complete();
  });
}

export function cancelCapture() {
  return new Promise(resolve => {
    stopRecognition();
    const recorder = activeRecorder;
    if (!recorder) {
      clearCapture();
      return resolve();
    }
    const complete = () => { clearCapture(); resolve(); };
    recorder.addEventListener('stop', complete, { once:true });
    recorder.addEventListener('error', complete, { once:true });
    try {
      if (recorder.state !== 'inactive') recorder.stop();
      else complete();
    } catch (_) { complete(); }
  });
}

export async function releaseCapture() {
  await cancelCapture();
}
