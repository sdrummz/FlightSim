// Engine and wind tones. No samples. The session turns them on and off.
// Piston RPM follows the throttle and the airspeed. Jet RPM follows the spool.

function clamp01(value) {
  return Math.max(0, Math.min(1, Number(value) || 0));
}

export function audioActive(phase, paused) {
  return phase === 'flying' && !paused;
}

export function pistonRpm(throttle, airspeed, cruiseSpeed = 60) {
  const fraction = clamp01(throttle);
  const speed = Math.max(0, airspeed) / Math.max(1, cruiseSpeed);
  const drive = Math.min(1, 0.18 + 0.67 * fraction + 0.15 * Math.min(1, speed));
  return 700 + (2700 - 700) * drive;
}

export function jetRpm(throttle, spool = null) {
  const fraction = spool == null ? clamp01(throttle) : clamp01(spool);
  return 42 + 58 * fraction;
}

export function engineFrequency(rpm, engine = 'piston') {
  if (engine === 'jet') return 70 + rpm * 3.4;
  return 48 + (rpm / 2700) * 150;
}

export function engineGain(throttle, airspeed, active) {
  if (!active) return 0;
  const fraction = clamp01(throttle);
  const speed = Math.min(1, Math.max(0, airspeed) / 90);
  return Math.min(0.055, 0.01 + 0.028 * fraction + 0.012 * speed);
}

export function windGain(airspeed, active) {
  if (!active) return 0;
  const speed = Math.max(0, airspeed);
  if (speed < 12) return 0;
  return Math.min(0.045, ((speed - 12) / 80) * 0.045);
}

export function createFlightAudio() {
  let context = null;
  let engine = null;
  let engineGainNode = null;
  let wind = null;
  let windFilter = null;
  let windGainNode = null;
  let last = { active: false, engineGain: 0, windGain: 0, rpm: 0, frequency: 0 };

  function ensure() {
    const AudioContext = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!AudioContext) return false;
    if (context) return true;
    context = new AudioContext();
    engine = context.createOscillator();
    engine.type = 'sawtooth';
    engine.frequency.value = 70;
    engineGainNode = context.createGain();
    engineGainNode.gain.value = 0;
    engine.connect(engineGainNode);
    engineGainNode.connect(context.destination);
    engine.start();

    const seconds = 1;
    const noise = context.createBuffer(1, context.sampleRate * seconds, context.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;
    wind = context.createBufferSource();
    wind.buffer = noise;
    wind.loop = true;
    windFilter = context.createBiquadFilter();
    windFilter.type = 'lowpass';
    windFilter.frequency.value = 900;
    windGainNode = context.createGain();
    windGainNode.gain.value = 0;
    wind.connect(windFilter);
    windFilter.connect(windGainNode);
    windGainNode.connect(context.destination);
    wind.start();
    return true;
  }

  return {
    get state() {
      return { ...last };
    },
    update({
      active = false,
      throttle = 0,
      airspeed = 0,
      rpm = 700,
      engine: engineKind = 'piston',
    } = {}) {
      const nextEngine = engineGain(throttle, airspeed, active);
      const nextWind = windGain(airspeed, active);
      const frequency = engineFrequency(rpm, engineKind);
      last = {
        active: Boolean(active),
        engineGain: nextEngine,
        windGain: nextWind,
        rpm,
        frequency,
      };
      if (!active && !context) return last;
      try {
        if (!ensure()) return last;
        if (context.state === 'suspended') context.resume();
        engine.frequency.value = frequency;
        engineGainNode.gain.value = nextEngine;
        windGainNode.gain.value = nextWind;
        windFilter.frequency.value = 500 + Math.min(1800, Math.max(0, airspeed) * 8);
      } catch {
        engineGainNode = null;
      }
      return last;
    },
    resume() {
      try {
        if (context && context.state === 'suspended') context.resume();
      } catch {
        // The tones stay quiet if the browser refuses the audio context.
      }
    },
  };
}
