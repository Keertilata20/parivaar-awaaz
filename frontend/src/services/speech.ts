// @ts-nocheck
let activeRecognition = null;
let activeStream = null;
let activeRecorder = null;
let activeUtterance = null;
let activeSpeechFinish = null;
let speechTimer = null;
let speechRequestId = 0;
let speechVoices = [];
let chunks = [];
let transcriptText = '';

const synthesis = () => window.speechSynthesis;

function refreshVoices() {
  speechVoices = synthesis()?.getVoices?.() || [];
  return speechVoices;
}

if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
  refreshVoices();
  const onVoicesChanged = refreshVoices;
  if (window.speechSynthesis.addEventListener) window.speechSynthesis.addEventListener('voiceschanged', onVoicesChanged);
  else window.speechSynthesis.onvoiceschanged = onVoicesChanged;
}

function hindiVoice() {
  const voices = refreshVoices();
  return voices.find(voice => voice.lang?.toLowerCase() === 'hi-in')
    || voices.find(voice => voice.lang?.toLowerCase().startsWith('hi-'))
    || null;
}

function waitForHindiVoice(timeoutMs = 5000) {
  if (hindiVoice()) return Promise.resolve(true);
  const engine = synthesis();
  if (!engine) return Promise.resolve(false);
  return new Promise(resolve => {
    let settled = false;
    let pollTimer = null;
    let timeoutTimer = null;
    const finish = available => {
      if (settled) return;
      settled = true;
      clearInterval(pollTimer);
      clearTimeout(timeoutTimer);
      if (engine.addEventListener) engine.removeEventListener?.('voiceschanged', checkVoices);
      resolve(available);
    };
    const checkVoices = () => {
      if (hindiVoice()) finish(true);
    };
    timeoutTimer = setTimeout(() => finish(Boolean(hindiVoice())), timeoutMs);
    pollTimer = setInterval(checkVoices, 100);
    if (engine.addEventListener) engine.addEventListener('voiceschanged', checkVoices);
  });
}

function voiceDetails(voice) {
  return voice ? {
    name:voice.name || '(unnamed)',
    lang:voice.lang || '(unknown)',
    localService:voice.localService ?? null,
  } : null;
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
export async function speak(text: string, { lang = 'hi-IN', rate = 0.88 }: {lang?:string;rate?:number} = {}): Promise<{ok:boolean;status:string;reason?:string;voice?:ReturnType<typeof voiceDetails>}> {
  if (!synthesis() || !text?.trim()) return { ok:false, status:'failed', reason:'unsupported' };

  const requestId = ++speechRequestId;
  const engine = synthesis();
  if (activeUtterance) {
    const previous = activeUtterance;
    engine.cancel();
    finishSpeech({ ok:false, status:'interrupted', reason:'interrupted' }, previous);
  }

  const normalizedLang = lang.toLowerCase();
  if (normalizedLang === 'hi-in' && !hindiVoice()) await waitForHindiVoice();
  if (requestId !== speechRequestId) return { ok:false, status:'interrupted', reason:'interrupted' };

  const utterance = new SpeechSynthesisUtterance(text.trim());
  const voice = normalizedLang === 'hi-in' ? hindiVoice() : null;
  if (normalizedLang === 'hi-in' && !voice) {
    const result = { ok:false, status:'no-voice', reason:'no-hindi-voice' };
    console.warn('Parivaar Awaaz TTS: no Hindi voice available', { lang, triedForMs:5000 });
    return result;
  }
  utterance.lang = lang;
  utterance.rate = rate;
  if (voice) utterance.voice = voice;
  const selectedVoice = voiceDetails(voice);
  console.info('Parivaar Awaaz TTS: selected voice', selectedVoice || { name:'browser default', lang, localService:null });

  return new Promise(resolve => {
    activeUtterance = utterance;
    activeSpeechFinish = resolve;
    utterance.onstart = () => console.info('Parivaar Awaaz TTS: speech started', selectedVoice);
    utterance.onend = () => {
      console.info('Parivaar Awaaz TTS: utterance completed', selectedVoice);
      finishSpeech({ ok:true, status:'completed', voice:selectedVoice }, utterance);
    };
    utterance.onerror = event => {
      const result = { ok:false, status:'failed', reason:event.error || 'speech-error', voice:selectedVoice };
      console.error('Parivaar Awaaz TTS: synthesis failed', result);
      finishSpeech(result, utterance);
    };
    const timeoutMs = Math.min(45000, Math.max(12000, Math.ceil(text.length * 260 / rate)));
    speechTimer = setTimeout(() => {
      if (activeUtterance !== utterance) return;
      engine.cancel();
      const result = { ok:false, status:'failed', reason:'timeout', voice:selectedVoice };
      console.error('Parivaar Awaaz TTS: synthesis failed', result);
      finishSpeech(result, utterance);
    }, timeoutMs);
    try {
      engine.speak(utterance);
    } catch (error) {
      const result = { ok:false, status:'failed', reason:error.name || 'speech-error', voice:selectedVoice };
      console.error('Parivaar Awaaz TTS: synthesis failed', result);
      finishSpeech(result, utterance);
    }
  });
}

export function stopSpeaking() {
  speechRequestId++;
  if (activeUtterance) {
    const current = activeUtterance;
    synthesis()?.cancel();
    finishSpeech({ ok:false, status:'cancelled', reason:'cancelled' }, current);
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

export async function beginCapture({ onTranscript = () => {}, onRecognitionError = () => {} }: { onTranscript?: (text:string)=>void; onRecognitionError?: (error:string)=>void } = {}): Promise<MediaStream> {
  if (typeof window !== 'undefined' && window.isSecureContext === false) throw new Error('MIC_REQUIRES_HTTPS');
  if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) throw new Error('MIC_UNAVAILABLE');
  if (activeRecorder || activeStream) throw new Error('CAPTURE_ALREADY_ACTIVE');

  activeStream = await navigator.mediaDevices.getUserMedia({ audio:true });
  chunks = [];
  transcriptText = '';

  try {
    const recorderTypes = [
      'audio/webm;codecs=opus',
      'audio/webm',
      'audio/mp4',
      'audio/ogg;codecs=opus',
      'audio/ogg',
    ];
    const Recorder = window.MediaRecorder;
    const recorderOptions = recorderTypes.find(type => {
      try { return Recorder.isTypeSupported?.(type) || false; }
      catch (_) { return false; }
    });
    if (typeof Recorder.isTypeSupported === 'function' && !recorderOptions) throw new Error('AUDIO_FORMAT_UNAVAILABLE');
    activeRecorder = recorderOptions
      ? new Recorder(activeStream, { mimeType:recorderOptions })
      : new Recorder(activeStream);
    const recorderMime = (activeRecorder.mimeType || '').split(';')[0].toLowerCase();
    if (recorderMime && !['audio/webm', 'audio/mp4', 'audio/ogg', 'audio/wav', 'audio/mpeg'].includes(recorderMime)) throw new Error('AUDIO_FORMAT_UNAVAILABLE');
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
  return activeStream!;
}

export function endCapture(): Promise<{blob:Blob|null;text:string}> {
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
