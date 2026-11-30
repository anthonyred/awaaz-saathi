import { detectScript } from './languageEngine.js';

export function createSimulatedVoiceAdapter() {
  return Object.freeze({
    submit(transcript) {
      const text = String(transcript ?? '').trim();
      if (!text) return { ok: false, reason: 'silence' };
      return { ok: true, transcript: text, confidence: null, detectedScript: detectScript(text), simulated: true };
    },
  });
}
