const speechLanguages = { te: 'te-IN', hi: 'hi-IN', en: 'en-IN' };

export function createSpeechOutputAdapter({ environment = globalThis, audioManifest = {} } = {}) {
  let activeAudio = null;

  function stop() {
    if (activeAudio) {
      activeAudio.pause();
      activeAudio.currentTime = 0;
      activeAudio = null;
    }
    environment.speechSynthesis?.cancel?.();
  }

  async function speak(promptId, language, text) {
    stop();
    const clip = audioManifest[language]?.[promptId];
    if (clip && typeof environment.Audio === 'function') {
      try {
        activeAudio = new environment.Audio(clip);
        await activeAudio.play();
        return { mode: 'clip', completed: true };
      } catch {
        activeAudio = null;
      }
    }

    const synthesis = environment.speechSynthesis;
    const Utterance = environment.SpeechSynthesisUtterance;
    if (!synthesis || typeof synthesis.speak !== 'function' || typeof Utterance !== 'function') {
      return { mode: 'text', completed: true, reason: 'unsupported' };
    }

    const locale = speechLanguages[language] ?? speechLanguages.en;
    const voice = synthesis.getVoices?.().find((candidate) => candidate.lang?.toLowerCase().startsWith(locale.slice(0, 2)));
    if (!voice) return { mode: 'text', completed: true, reason: 'missing_voice' };

    return new Promise((resolve) => {
      const utterance = new Utterance(text);
      utterance.lang = locale;
      utterance.voice = voice;
      utterance.onend = () => resolve({ mode: 'synthesis', completed: true });
      utterance.onerror = () => resolve({ mode: 'text', completed: true, reason: 'synthesis_error' });
      synthesis.speak(utterance);
    });
  }

  return Object.freeze({ speak, replay: speak, stop });
}
