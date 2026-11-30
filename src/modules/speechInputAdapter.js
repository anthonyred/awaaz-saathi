import { detectScript } from './languageEngine.js';
import { recognitionConstructor } from './capabilityDetection.js';

export const SPEECH_TIMEOUT_MS = 8000;
export const SPEECH_CONFIDENCE_THRESHOLD = 0.5;

const recognitionLanguages = { te: 'te-IN', hi: 'hi-IN', en: 'en-IN' };

function reasonForBrowserError(error) {
  if (error === 'not-allowed' || error === 'service-not-allowed') return 'permission_denied';
  if (error === 'no-speech') return 'silence';
  if (error === 'aborted') return 'aborted';
  return 'recognition_error';
}

export function createSpeechInputAdapter(environment = globalThis) {
  let activeRecognition = null;
  let activeTimer = null;
  let activeFinish = null;

  function stop() {
    if (activeTimer !== null) environment.clearTimeout(activeTimer);
    activeTimer = null;
    const current = activeRecognition;
    activeRecognition = null;
    const finish = activeFinish;
    activeFinish = null;
    finish?.({ ok: false, reason: 'aborted' });
    if (current) {
      try { current.abort(); } catch { /* Already stopped by the browser. */ }
    }
  }

  function listen(language) {
    const Recognition = recognitionConstructor(environment);
    if (!Recognition) return Promise.resolve({ ok: false, reason: 'unsupported' });

    stop();
    return new Promise((resolve) => {
      const recognition = new Recognition();
      let settled = false;
      const finish = (result) => {
        if (settled) return;
        settled = true;
        if (activeTimer !== null) environment.clearTimeout(activeTimer);
        activeTimer = null;
        if (activeRecognition === recognition) activeRecognition = null;
        if (activeFinish === finish) activeFinish = null;
        resolve(result);
      };
      activeFinish = finish;

      recognition.lang = recognitionLanguages[language] ?? recognitionLanguages.en;
      recognition.continuous = false;
      recognition.interimResults = false;
      recognition.maxAlternatives = 1;
      recognition.onresult = (event) => {
        const alternative = event.results?.[0]?.[0];
        const transcript = alternative?.transcript?.trim() ?? '';
        const confidence = alternative?.confidence;
        if (!transcript) return finish({ ok: false, reason: 'silence' });
        if (typeof confidence !== 'number' || confidence < SPEECH_CONFIDENCE_THRESHOLD) {
          return finish({ ok: false, reason: 'low_confidence', confidence, transcript, detectedScript: detectScript(transcript) });
        }
        return finish({ ok: true, transcript, confidence, detectedScript: detectScript(transcript), simulated: false });
      };
      recognition.onerror = (event) => finish({ ok: false, reason: reasonForBrowserError(event.error) });
      recognition.onnomatch = () => finish({ ok: false, reason: 'low_confidence' });
      recognition.onend = () => finish({ ok: false, reason: 'silence' });
      activeRecognition = recognition;
      activeTimer = environment.setTimeout(() => {
        finish({ ok: false, reason: 'timeout' });
        try { recognition.abort(); } catch { /* Timeout result is authoritative. */ }
      }, SPEECH_TIMEOUT_MS);

      try {
        recognition.start();
      } catch (error) {
        finish({ ok: false, reason: error?.name === 'NotAllowedError' ? 'permission_denied' : 'recognition_error' });
      }
    });
  }

  return Object.freeze({ listen, stop });
}
