const speechLanguages = { te: 'te-IN', hi: 'hi-IN', en: 'en-IN' };
const fallbackLanguages = { te: ['te-IN'], hi: ['hi-IN'], en: ['en-IN'] };

function languageVoices(environment, prefix) {
  return (environment.speechSynthesis?.getVoices?.() ?? [])
    .filter((voice) => voice.lang?.toLowerCase().startsWith(prefix.toLowerCase()))
    .map((voice) => ({ name: voice.name, lang: voice.lang, default: Boolean(voice.default) }));
}

export function createSpeechOutputAdapter({ environment = globalThis, audioManifest = {}, recordingList = {} } = {}) {
  let activeAudio = null;
  let cancelActiveAudio = null;
  let queue = Promise.resolve();
  let generation = 0;

  function stop() {
    generation += 1;
    if (activeAudio) {
      cancelActiveAudio?.();
      activeAudio.pause();
      activeAudio.currentTime = 0;
      activeAudio = null;
      cancelActiveAudio = null;
    }
    environment.speechSynthesis?.cancel?.();
    queue = Promise.resolve();
  }

  function getVoiceInventory() {
    return Object.freeze({
      te: languageVoices(environment, 'te'),
      hi: languageVoices(environment, 'hi'),
      en: languageVoices(environment, 'en'),
    });
  }

  function getVoiceStatus(language, voiceRole = 'guide') {
    const target = speechLanguages[language] ?? speechLanguages.en;
    const candidates = fallbackLanguages[language] ?? fallbackLanguages.en;
    const inventory = getVoiceInventory();
    const choices = candidates.flatMap((locale) => inventory[locale.slice(0, 2)] ?? []);
    const primary = choices[0];
    const doctorVoice = voiceRole === 'doctor' && primary
      ? choices.find((voice) => voice.name !== primary.name || voice.lang !== primary.lang)
      : null;
    const selected = voiceRole === 'doctor' ? doctorVoice : primary;
    if (voiceRole === 'doctor' && !selected) return { available: false, target, reason: 'missing_distinct_voice', distinctVoice: false, inventory };
    if (!selected) return { available: false, target, reason: 'missing_voice', distinctVoice: false, inventory };
    return {
      available: true,
      target,
      voice: selected,
      fallback: !selected.lang?.toLowerCase().startsWith(target.slice(0, 2).toLowerCase()),
      distinctVoice: voiceRole !== 'doctor' || selected !== primary,
      inventory,
    };
  }

  function speak(promptId, language, text, { voiceRole = 'guide' } = {}) {
    const taskGeneration = generation;
    const run = async () => {
      if (taskGeneration !== generation) return { mode: 'text', completed: false, reason: 'cancelled' };
      const clip = audioManifest[language]?.[promptId]
        ?? (recordingList[promptId]?.[language] ? `/audio/${language}/${encodeURIComponent(promptId)}.mp3` : null);
      if (clip && typeof environment.Audio === 'function') {
        try {
          activeAudio = new environment.Audio(clip);
          await new Promise((resolve, reject) => {
            cancelActiveAudio = () => resolve();
            activeAudio.onended = resolve;
            activeAudio.onerror = reject;
            Promise.resolve(activeAudio.play()).catch(reject);
          });
          activeAudio = null;
          cancelActiveAudio = null;
          return { mode: 'clip', completed: true, locale: language };
        } catch {
          activeAudio = null;
          cancelActiveAudio = null;
        }
      }

      const synthesis = environment.speechSynthesis;
      const Utterance = environment.SpeechSynthesisUtterance;
      if (!synthesis || typeof synthesis.speak !== 'function' || typeof Utterance !== 'function') {
        return { mode: 'text', completed: true, reason: 'unsupported', inventory: getVoiceInventory() };
      }
      const status = getVoiceStatus(language, voiceRole);
      if (!status.available) return { mode: 'text', completed: true, reason: status.reason, distinctVoice: status.distinctVoice, inventory: status.inventory };

      return new Promise((resolve) => {
        const utterance = new Utterance(text);
        utterance.lang = status.voice.lang;
        utterance.voice = status.voice;
        utterance.onend = () => resolve({ mode: 'synthesis', completed: true, locale: status.voice.lang, fallback: status.fallback, distinctVoice: status.distinctVoice, voiceRole, voice: status.voice.name, inventory: status.inventory });
        utterance.onerror = (event) => resolve({ mode: 'text', completed: true, reason: event?.error ?? 'synthesis_error', fallback: status.fallback, distinctVoice: status.distinctVoice, voiceRole, voice: status.voice.name, inventory: status.inventory });
        // The browser synthesis queue serializes speech calls in click order.
        synthesis.speak(utterance);
      });
    };
    const pending = queue.then(run, run);
    queue = pending.then(() => undefined, () => undefined);
    return pending;
  }

  return Object.freeze({ speak, replay: speak, stop, getVoiceInventory, getVoiceStatus });
}
