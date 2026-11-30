import { detectScript } from './languageEngine.js';
import { recognitionConstructor } from './capabilityDetection.js';

export const SPEECH_TIMEOUT_MS = 8000;
export const SPEECH_CONFIDENCE_THRESHOLD = 0.5;

const recognitionLanguages = { te: 'te-IN', hi: 'hi-IN', en: 'en-IN' };

function logEvent(event, onEvent) {
  const detail = Object.freeze({ at: new Date().toISOString(), ...event });
  console.info('[Awaaz Saathi speech input]', detail);
  onEvent?.(detail);
}

export function createSpeechInputAdapter(environment = globalThis) {
  let activeRecognition = null;
  let activeTimer = null;
  let activeFinish = null;
  let activePromise = null;

  function stop() {
    if (activeTimer !== null) environment.clearTimeout(activeTimer);
    activeTimer = null;
    const current = activeRecognition;
    const finish = activeFinish;
    if (current) {
      logEvent({ type: 'abort', reason: 'user-stop' });
      try { current.abort(); } catch { /* Already stopped by the browser. */ }
    }
    finish?.({ ok: false, reason: 'aborted' });
  }

  function listen(language, { onEvent } = {}) {
    // A rapid double click shares the active request; a second instance is never started.
    if (activePromise) return activePromise;
    const Recognition = recognitionConstructor(environment);
    if (!Recognition) {
      logEvent({ type: 'unsupported', reason: 'unsupported' }, onEvent);
      return Promise.resolve({ ok: false, reason: 'unsupported' });
    }

    const recognition = new Recognition();
    const locale = recognitionLanguages[language] ?? recognitionLanguages.en;
    let settled = false;
    let resolveRequest;
    activePromise = new Promise((resolve) => { resolveRequest = resolve; });
    const request = activePromise;
    const finish = (result) => {
      if (settled) return;
      settled = true;
      if (activeTimer !== null) environment.clearTimeout(activeTimer);
      activeTimer = null;
      const finalResult = { ...result, language: locale };
      if (result.transcript) logEvent({ type: 'heard', transcript: result.transcript, confidence: result.confidence, detectedScript: result.detectedScript, reason: result.reason ?? null }, onEvent);
      resolveRequest(finalResult);
    };
    activeFinish = finish;

    recognition.lang = locale;
    recognition.continuous = false;
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;
    for (const eventName of ['audiostart', 'audioend', 'soundstart', 'soundend', 'speechstart', 'speechend']) {
      recognition[`on${eventName}`] = () => logEvent({ type: eventName, language: locale }, onEvent);
    }
    recognition.onstart = () => logEvent({ type: 'listening', language: locale }, onEvent);
    recognition.onresult = (event) => {
      logEvent({ type: 'result-event', resultIndex: event.resultIndex ?? 0 }, onEvent);
      const alternative = event.results?.[0]?.[0];
      const transcript = alternative?.transcript?.trim() ?? '';
      const confidence = alternative?.confidence;
      if (!transcript) return finish({ ok: false, reason: 'no-speech' });
      const detectedScript = detectScript(transcript);
      if (typeof confidence !== 'number' || confidence < SPEECH_CONFIDENCE_THRESHOLD) {
        return finish({ ok: false, reason: 'low_confidence', confidence, transcript, detectedScript });
      }
      return finish({ ok: true, transcript, confidence, detectedScript, simulated: false });
    };
    recognition.onerror = (event) => {
      const reason = event.error || 'recognition_error';
      logEvent({ type: 'error', reason, message: event.message ?? '' }, onEvent);
      finish({ ok: false, reason });
    };
    recognition.onnomatch = () => {
      logEvent({ type: 'nomatch', reason: 'no-match' }, onEvent);
      finish({ ok: false, reason: 'low_confidence' });
    };
    recognition.onend = () => {
      logEvent({ type: 'end', reason: settled ? 'complete' : 'no-speech' }, onEvent);
      if (!settled) finish({ ok: false, reason: 'no-speech' });
      if (activeRecognition === recognition) activeRecognition = null;
      if (activeFinish === finish) activeFinish = null;
      activePromise = null;
    };
    activeRecognition = recognition;
    activeTimer = environment.setTimeout(() => {
      logEvent({ type: 'timeout', timeoutMs: SPEECH_TIMEOUT_MS }, onEvent);
      finish({ ok: false, reason: 'timeout' });
      try { recognition.abort(); } catch { /* Timeout result is authoritative. */ }
    }, SPEECH_TIMEOUT_MS);

    try {
      logEvent({ type: 'start-request', language: locale }, onEvent);
      recognition.start();
    } catch (error) {
      const reason = error?.name === 'NotAllowedError' ? 'not-allowed' : error?.name === 'InvalidStateError' ? 'invalid-state' : 'recognition_error';
      logEvent({ type: 'start-error', reason, message: error?.message ?? '' }, onEvent);
      finish({ ok: false, reason });
      if (activeRecognition === recognition) activeRecognition = null;
      if (activeFinish === finish) activeFinish = null;
      activePromise = null;
    }
    return request;
  }

  return Object.freeze({ listen, stop });
}
