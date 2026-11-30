// @ts-nocheck
import { configureHindiUtterance, readVoices, selectHindiVoice, waitForHindiVoice, voiceLanguage } from './speech-voices.mjs';
let activeRecognition = null;
let activeStream = null;
let activeRecorder = null;
let activeUtterance = null;
let activeSpeechFinish = null;
let speechTimer = null;
let speechRequestId = 0;
let speechVoices = [];
let lastSpeechError = null;
const speechDiagnosticListeners = new Set();
let chunks = [];
let transcriptText = '';

const synthesis = () => window.speechSynthesis;

function voiceDetails(voice) {
  return voice ? {
    name:voice.name || '(unnamed)',
    lang:voice.lang || '(unknown)',
    default:Boolean(voice.default),
    localService:voice.localService ?? null,
  } : null;
}

function diagnosticSnapshot() {
  const engine = typeof window !== 'undefined' ? synthesis() : null;
  speechVoices = readVoices(engine);
  const selected = selectHindiVoice(speechVoices);
  return {
    ttsAvailable:Boolean(engine && typeof engine.speak === 'function' && typeof engine.getVoices === 'function'),
    voiceCount:speechVoices.length,
    voices:speechVoices.flatMap(voice => { const details=voiceDetails(voice); return details ? [details] : []; }),
    selectedHindiVoice:voiceDetails(selected),
    selection:selected ? (voiceLanguage(selected) === 'hi-in' ? 'exact hi-IN' : 'alternate Hindi locale') : 'none exposed',
    lastPlaybackError:lastSpeechError,
  };
}

function publishSpeechDiagnostics(stage) {
  const snapshot = diagnosticSnapshot();
  if (stage) console.info('Parivaar Awaaz TTS diagnostics', { stage, ...snapshot });
  speechDiagnosticListeners.forEach(listener => listener(snapshot));
  return snapshot;
}

function refreshVoices(stage) {
  speechVoices = readVoices(typeof window !== 'undefined' ? synthesis() : null);
  if (stage) publishSpeechDiagnostics(stage);
  return speechVoices;
}

function onVoicesChanged() { refreshVoices('voiceschanged'); }

if (typeof window !== 'undefined' && synthesis()) {
  const engine = synthesis();
  if (engine.addEventListener) engine.addEventListener('voiceschanged', onVoicesChanged);
  else {
    const previous = engine.onvoiceschanged;
    engine.onvoiceschanged = event => { previous?.call(engine, event); onVoicesChanged(); };
  }
  refreshVoices('startup');
}

function hindiVoice() {
  return selectHindiVoice(refreshVoices());
}

export function getSpeechDiagnostics() { return diagnosticSnapshot(); }

export function subscribeSpeechDiagnostics(listener) {
  speechDiagnosticListeners.add(listener);
  listener(diagnosticSnapshot());
  return () => speechDiagnosticListeners.delete(listener);
}

export async function prepareHindiVoice({ timeoutMs = 12000 } = {}) {
  const engine = typeof window !== 'undefined' ? synthesis() : null;
  const result = await waitForHindiVoice(engine, {
    timeoutMs,
    onVoices:voices => {
      speechVoices = voices;
      publishSpeechDiagnostics('voice-list-updated');
    },
  });
  speechVoices = result.voices;
  publishSpeechDiagnostics(`discovery-${result.reason}`);
  return { ...result, diagnostics:diagnosticSnapshot() };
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
  const diagnostics = diagnosticSnapshot();
  return {
    tts: diagnostics.ttsAvailable,
    hindiVoice: Boolean(diagnostics.selectedHindiVoice),
    recognition: typeof window !== 'undefined' && !!(window.SpeechRecognition || window.webkitSpeechRecognition),
    recording: typeof navigator !== 'undefined' && !!(navigator.mediaDevices?.getUserMedia && window.MediaRecorder),
  };
}

/**
 * Speak one utterance at a time. A later request intentionally replaces the
 * current one, while callers receive a settled result even when it is canceled.
 */
export async function speak(text: string, { lang = 'hi-IN', rate = 0.88 }: {lang?:string;rate?:number} = {}): Promise<{ok:boolean;status:string;reason?:string;voice?:ReturnType<typeof voiceDetails>}> {
  const engine = typeof window !== 'undefined' ? synthesis() : null;
  if (!engine || typeof engine.speak !== 'function' || !text?.trim()) {
    lastSpeechError = 'speech-synthesis-unavailable';
    publishSpeechDiagnostics('playback-unavailable');
    return { ok:false, status:'failed', reason:'speech-synthesis-unavailable' };
  }

  const requestId = ++speechRequestId;
  if (activeUtterance) {
    const previous = activeUtterance;
    engine.cancel();
    finishSpeech({ ok:false, status:'interrupted', reason:'interrupted' }, previous);
  }

  const normalizedLang = lang.toLowerCase();
  const requestedHindi = /^hi(?:-|$)/i.test(normalizedLang);
  let voice = requestedHindi ? hindiVoice() : null;
  if (requestedHindi && !voice) {
    const discovery = await prepareHindiVoice();
    voice = discovery.voice;
  }
  if (requestId !== speechRequestId) return { ok:false, status:'interrupted', reason:'interrupted' };

  const utterance = new SpeechSynthesisUtterance(text.trim());
  if (requestedHindi && !voice) {
    const result = { ok:false, status:'no-voice', reason:'browser-does-not-expose-hindi-voice' };
    console.warn('Parivaar Awaaz TTS: browser did not expose a Hindi voice', diagnosticSnapshot());
    return result;
  }
  if (requestedHindi) configureHindiUtterance(utterance, voice, rate);
  else { utterance.lang = lang; utterance.rate = rate; }
  const selectedVoice = voiceDetails(voice);
  lastSpeechError = null;
  console.info('Parivaar Awaaz TTS: selected voice', selectedVoice || { name:'browser default', lang, localService:null });
  publishSpeechDiagnostics('playback-requested');

  return new Promise(resolve => {
    activeUtterance = utterance;
    activeSpeechFinish = resolve;
    utterance.onstart = () => {
      console.info('Parivaar Awaaz TTS: speech started', selectedVoice);
      publishSpeechDiagnostics('speech-started');
    };
    utterance.onend = () => {
      console.info('Parivaar Awaaz TTS: utterance completed', selectedVoice);
      publishSpeechDiagnostics('utterance-completed');
      finishSpeech({ ok:true, status:'completed', voice:selectedVoice }, utterance);
    };
    utterance.onerror = event => {
      const error = event.error || 'speech-error';
      lastSpeechError = error;
      const result = { ok:false, status:'failed', reason:error, voice:selectedVoice };
      console.error('Parivaar Awaaz TTS: browser playback error', { ...result, diagnostics:diagnosticSnapshot() });
      publishSpeechDiagnostics('playback-error');
      finishSpeech(result, utterance);
    };
    const timeoutMs = Math.min(45000, Math.max(12000, Math.ceil(text.length * 260 / rate)));
    speechTimer = setTimeout(() => {
      if (activeUtterance !== utterance) return;
      engine.cancel();
      const result = { ok:false, status:'failed', reason:'timeout', voice:selectedVoice };
      lastSpeechError = 'timeout';
      console.error('Parivaar Awaaz TTS: browser playback error', { ...result, diagnostics:diagnosticSnapshot() });
      publishSpeechDiagnostics('playback-timeout');
      finishSpeech(result, utterance);
    }, timeoutMs);
    try {
      engine.speak(utterance);
    } catch (error) {
      const reason = error.name || 'speech-error';
      const result = { ok:false, status:'failed', reason, voice:selectedVoice };
      lastSpeechError = reason;
      console.error('Parivaar Awaaz TTS: browser playback error', { ...result, diagnostics:diagnosticSnapshot() });
      publishSpeechDiagnostics('playback-error');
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
