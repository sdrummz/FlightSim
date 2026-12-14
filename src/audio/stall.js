// Stall horn. The tone follows the stall light and stays silent while paused.

export function hornShouldPlay(stalled, paused) {
  return Boolean(stalled) && !paused;
}

export function createStallHorn() {
  let context = null;
  let oscillator = null;
  let gain = null;

  function ensure() {
    const AudioContext = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!AudioContext) return false;
    if (context) return true;
    context = new AudioContext();
    oscillator = context.createOscillator();
    gain = context.createGain();
    oscillator.type = 'square';
    oscillator.frequency.value = 420;
    gain.gain.value = 0;
    oscillator.connect(gain);
    gain.connect(context.destination);
    oscillator.start();
    return true;
  }

  return {
    update(stalled, paused) {
      const play = hornShouldPlay(stalled, paused);
      if (!play && !context) return;
      try {
        if (!ensure()) return;
        if (context.state === 'suspended') context.resume();
        gain.gain.value = play ? 0.045 : 0;
      } catch {
        gain = null;
      }
    },
    resume() {
      try {
        if (context && context.state === 'suspended') context.resume();
      } catch {
        // The horn stays quiet if the browser refuses the audio context.
      }
    },
  };
}
