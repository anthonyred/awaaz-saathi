export function createInputLevelMeter(environment = globalThis) {
  let stream = null;
  let context = null;
  let frame = null;
  let stopped = true;

  function stop() {
    stopped = true;
    if (frame !== null) environment.cancelAnimationFrame?.(frame);
    frame = null;
    stream?.getTracks?.().forEach((track) => track.stop());
    stream = null;
    context?.close?.().catch?.(() => {});
    context = null;
  }

  async function start(onLevel) {
    stop();
    stopped = false;
    const getUserMedia = environment.navigator?.mediaDevices?.getUserMedia;
    const AudioContext = environment.AudioContext ?? environment.webkitAudioContext;
    if (typeof getUserMedia !== 'function' || typeof AudioContext !== 'function') {
      onLevel?.(null);
      return false;
    }
    try {
      stream = await getUserMedia.call(environment.navigator.mediaDevices, { audio: true });
      if (stopped) { stream.getTracks().forEach((track) => track.stop()); stream = null; return false; }
      context = new AudioContext();
      const source = context.createMediaStreamSource(stream);
      const analyser = context.createAnalyser();
      analyser.fftSize = 512;
      source.connect(analyser);
      const samples = new Uint8Array(analyser.fftSize);
      const sample = () => {
        if (stopped || !analyser) return;
        analyser.getByteTimeDomainData(samples);
        let sum = 0;
        for (const value of samples) {
          const centered = (value - 128) / 128;
          sum += centered * centered;
        }
        onLevel?.(Math.min(1, Math.sqrt(sum / samples.length) * 5));
        frame = environment.requestAnimationFrame(sample);
      };
      sample();
      return true;
    } catch {
      stop();
      onLevel?.(null);
      return false;
    }
  }

  return Object.freeze({ start, stop });
}
