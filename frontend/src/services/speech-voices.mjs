export const HINDI_TTS_UNAVAILABLE_MESSAGE = 'इस ब्राउज़र या डिवाइस में हिन्दी टेक्स्ट-टू-स्पीच आवाज़ उपलब्ध नहीं है। डिवाइस की भाषा और स्पीच सेटिंग में हिन्दी आवाज़ जोड़ें या चालू करें। लिखे निर्देश, आवाज़ संदेश भेजना और मूल रिकॉर्डिंग सुनना फिर भी उपलब्ध हैं।';

export function voiceLanguage(voice) {
  return String(voice?.lang || '').trim().toLowerCase().replaceAll('_', '-');
}

export function selectHindiVoice(voices = []) {
  const list = Array.isArray(voices) ? voices : [];
  return list.find(voice => voiceLanguage(voice) === 'hi-in')
    || list.find(voice => /^hi(?:-|$)/i.test(voiceLanguage(voice)))
    || null;
}

export function readVoices(engine) {
  if (!engine || typeof engine.getVoices !== 'function') return [];
  try {
    const voices = engine.getVoices();
    return Array.isArray(voices) ? voices : [];
  } catch {
    return [];
  }
}

/** Wait for an asynchronously populated browser voice list without caching an empty result. */
export function waitForHindiVoice(engine, { timeoutMs = 12000, pollMs = 100, onVoices = () => {} } = {}) {
  if (!engine || typeof engine.getVoices !== 'function') {
    return Promise.resolve({ voice: null, voices: [], reason: 'unsupported' });
  }

  let voices = readVoices(engine);
  let voice = selectHindiVoice(voices);
  if (voice) return Promise.resolve({ voice, voices, reason: 'available' });

  return new Promise(resolve => {
    let settled = false;
    let pollTimer;
    let timeoutTimer;
    let previousHandler;
    let lastVoiceSignature = JSON.stringify(voices.map(item => [item.name, item.lang, item.default]));
    const reportVoices = nextVoices => {
      const signature = JSON.stringify(nextVoices.map(item => [item.name, item.lang, item.default]));
      if (signature !== lastVoiceSignature) {
        lastVoiceSignature = signature;
        onVoices(nextVoices);
      }
    };
    const canAddListener = typeof engine.addEventListener === 'function';
    const handler = () => {
      voices = readVoices(engine);
      voice = selectHindiVoice(voices);
      reportVoices(voices);
      if (voice) finish('available');
    };
    const finish = reason => {
      if (settled) return;
      settled = true;
      clearInterval(pollTimer);
      clearTimeout(timeoutTimer);
      if (canAddListener) engine.removeEventListener?.('voiceschanged', handler);
      else if (engine.onvoiceschanged === chainedHandler) engine.onvoiceschanged = previousHandler || null;
      resolve({ voice:reason === 'available' ? voice : null, voices, reason });
    };
    const chainedHandler = event => {
      try { previousHandler?.call(engine, event); } finally { handler(); }
    };

    if (canAddListener) engine.addEventListener('voiceschanged', handler);
    else {
      previousHandler = engine.onvoiceschanged;
      engine.onvoiceschanged = chainedHandler;
    }
    pollTimer = setInterval(handler, pollMs);
    timeoutTimer = setTimeout(() => {
      voices = readVoices(engine);
      voice = selectHindiVoice(voices);
      reportVoices(voices);
      finish(voice ? 'available' : 'timeout');
    }, timeoutMs);
    // Re-read after subscribing to cover a voice list that changed between the initial read and listener setup.
    handler();
  });
}

export function configureHindiUtterance(utterance, voice, rate = 0.88) {
  utterance.lang = 'hi-IN';
  utterance.rate = rate;
  utterance.voice = voice;
  return utterance;
}
