// One impact, synthesized. A low body, a short crack, and a noise thud.
// No samples. The flight click has to arm the context or the browser
// keeps the sound suspended.

function clamp01(value) {
  return Math.max(0, Math.min(1, Number(value) || 0));
}

export function impactMix(age, reason = 'descent rate') {
  if (!(age >= 0)) return { thud: 0, crack: 0, body: 0 };
  const wing = reason === 'wing strike';
  const attack = age < 0.012 ? age / 0.012 : 1;
  const thud = clamp01(attack * Math.exp(-age * (wing ? 10 : 7))) * (wing ? 0.22 : 0.34);
  const crack = clamp01(attack * Math.exp(-age * (wing ? 14 : 24))) * (wing ? 0.28 : 0.16);
  const body = clamp01((age < 0.02 ? age / 0.02 : 1) * Math.exp(-age * 6)) * (wing ? 0.16 : 0.24);
  return { thud, crack, body };
}

function noiseBuffer(context, seconds) {
  const noise = context.createBuffer(1, Math.floor(context.sampleRate * seconds), context.sampleRate);
  const data = noise.getChannelData(0);
  for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;
  return noise;
}

function envelope(gain, now, peak, attack, release) {
  const node = gain.gain;
  node.cancelScheduledValues(now);
  node.setValueAtTime(0.0001, now);
  node.exponentialRampToValueAtTime(Math.max(0.0002, peak), now + attack);
  node.exponentialRampToValueAtTime(0.0001, now + attack + release);
}

export function createImpactAudio() {
  let context = null;
  let played = false;

  function arm() {
    const AudioContext = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!AudioContext) return false;
    if (!context) context = new AudioContext();
    if (context.state === 'suspended') context.resume();
    return true;
  }

  return {
    get played() {
      return played;
    },
    arm,
    reset() {
      played = false;
    },
    play(reason = 'descent rate') {
      if (played) return false;
      try {
        if (!arm()) return false;
        const wing = reason === 'wing strike';
        const mix = impactMix(0.02, reason);
        const now = context.currentTime;
        const duration = 0.6;
        const buffer = noiseBuffer(context, duration);

        const thud = context.createBufferSource();
        thud.buffer = buffer;
        const low = context.createBiquadFilter();
        low.type = 'lowpass';
        low.frequency.value = wing ? 420 : 160;
        const thudGain = context.createGain();
        envelope(thudGain, now, mix.thud, 0.012, wing ? 0.28 : 0.42);
        thud.connect(low);
        low.connect(thudGain);
        thudGain.connect(context.destination);

        const crack = context.createBufferSource();
        crack.buffer = buffer;
        const band = context.createBiquadFilter();
        band.type = 'bandpass';
        band.frequency.value = wing ? 1800 : 1100;
        band.Q.value = 0.8;
        const crackGain = context.createGain();
        envelope(crackGain, now, mix.crack, 0.006, wing ? 0.16 : 0.09);
        crack.connect(band);
        band.connect(crackGain);
        crackGain.connect(context.destination);

        const body = context.createOscillator();
        body.type = 'sine';
        body.frequency.setValueAtTime(wing ? 140 : 86, now);
        body.frequency.exponentialRampToValueAtTime(34, now + 0.36);
        const bodyGain = context.createGain();
        envelope(bodyGain, now, mix.body, 0.016, 0.38);
        body.connect(bodyGain);
        bodyGain.connect(context.destination);

        thud.start(now);
        thud.stop(now + duration);
        crack.start(now);
        crack.stop(now + 0.2);
        body.start(now);
        body.stop(now + 0.42);
        played = true;
        return true;
      } catch {
        return false;
      }
    },
  };
}
