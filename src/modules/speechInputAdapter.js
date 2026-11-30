import { detectScript } from './languageEngine.js';
import { recognitionConstructor } from './capabilityDetection.js';

export const SPEECH_TIMEOUT_MS = 12000;
export const SPEECH_CONFIDENCE_THRESHOLD = 0.5;
export const MAX_TRANSCRIPT_CHARACTERS = 256;

const recognitionLanguages = { te: 'te-IN', hi: 'hi-IN', en: 'en-IN' };

function logEvent(event, onEvent) {
  const detail = Object.freeze({ at: new Date().toISOString(), ...event });
  const { transcript: _transcript, message: _message, ...safeLog } = detail;
  console.info('[Awaaz Saathi speech input]', safeLog);
  onEvent?.(detail);
}

export function createSpeechInputAdapter(environment = globalThis) {
  let activeRecognition = null;
  let activeTimer = null;
  let activePromise = null;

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
    let heardSpeech = false;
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

    const clearSilenceTimer = () => {
      if (activeTimer !== null) environment.clearTimeout(activeTimer);
      activeTimer = null;
    };
    const armSilenceTimer = () => {
      clearSilenceTimer();
      activeTimer = environment.setTimeout(() => {
        logEvent({ type: 'timeout', timeoutMs: SPEECH_TIMEOUT_MS, afterSpeech: heardSpeech }, onEvent);
        finish({ ok: false, reason: 'timeout' });
        // Do not abort here: Web Speech can deliver delayed speech/result events.
      }, SPEECH_TIMEOUT_MS);
    };

    recognition.lang = locale;
    recognition.continuous = false;
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;
    recognition.onaudiostart = () => {
      logEvent({ type: 'audiostart', language: locale }, onEvent);
      armSilenceTimer();
    };
    recognition.onaudioend = () => logEvent({ type: 'audioend', language: locale }, onEvent);
    recognition.onsoundstart = () => logEvent({ type: 'soundstart', language: locale }, onEvent);
    recognition.onsoundend = () => logEvent({ type: 'soundend', language: locale }, onEvent);
    recognition.onspeechstart = () => {
      heardSpeech = true;
      clearSilenceTimer();
      logEvent({ type: 'speechstart', language: locale }, onEvent);
    };
    recognition.onspeechend = () => {
      logEvent({ type: 'speechend', language: locale }, onEvent);
      if (!settled) armSilenceTimer();
    };
    recognition.onstart = () => logEvent({ type: 'listening', language: locale }, onEvent);
    recognition.onresult = (event) => {
      logEvent({ type: 'result-event', resultIndex: event.resultIndex ?? 0 }, onEvent);
      const alternative = event.results?.[0]?.[0];
      const transcript = alternative?.transcript?.trim() ?? '';
      const confidence = alternative?.confidence;
      if (!transcript) return finish({ ok: false, reason: 'no-speech' });
      if (Array.from(transcript).length > MAX_TRANSCRIPT_CHARACTERS) {
        return finish({ ok: false, reason: 'input_too_long', transcript, confidence });
      }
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
      activePromise = null;
    };
    activeRecognition = recognition;
    try {
      logEvent({ type: 'start-request', language: locale }, onEvent);
      recognition.start();
    } catch (error) {
      const reason = error?.name === 'NotAllowedError' ? 'not-allowed' : error?.name === 'InvalidStateError' ? 'invalid-state' : 'recognition_error';
      logEvent({ type: 'start-error', reason, message: error?.message ?? '' }, onEvent);
      finish({ ok: false, reason });
      if (activeRecognition === recognition) activeRecognition = null;
      activePromise = null;
    }
    return request;
  }

  return Object.freeze({ listen });
}
