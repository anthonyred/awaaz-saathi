export function detectCapabilities(environment = globalThis) {
  const SpeechRecognition = environment.SpeechRecognition ?? environment.webkitSpeechRecognition;
  let storage = false;
  try { storage = typeof environment.localStorage !== 'undefined'; } catch { storage = false; }
  return Object.freeze({
    speechInput: typeof SpeechRecognition === 'function',
    speechOutput: typeof environment.speechSynthesis?.speak === 'function'
      && typeof environment.SpeechSynthesisUtterance === 'function',
    audioPlayback: typeof environment.Audio === 'function',
    storage,
    microphoneRequested: false,
  });
}

export function recognitionConstructor(environment = globalThis) {
  return environment.SpeechRecognition ?? environment.webkitSpeechRecognition ?? null;
}
