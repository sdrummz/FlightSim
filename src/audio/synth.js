// Engine and wind tones. No samples. A piston is exhaust pulses at the
// firing rate, with an idle lope that smooths out as the throttle comes up.
// A jet is a fan whine plus a band of rush. Wind is filtered noise.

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

// Four-cylinder, four-stroke: two firing pulses per revolution.
export function pistonFiringHz(rpm) {
  return Math.max(12, rpm / 30);
}

// The lope is obvious at idle and nearly gone at full throttle.
export function pistonLope(throttle) {
  return 0.04 + 0.2 * (1 - clamp01(throttle));
}

export function pistonCutoff(throttle, rpm) {
  return 180 + clamp01(throttle) * 1500 + (Math.max(0, rpm) / 2700) * 700;
}

export function jetFanHz(n1) {
  return 140 + Math.max(0, n1) * 5.5;
}

export function jetRushHz(throttle) {
  return 320 + clamp01(throttle) * 1900;
}

export function engineFrequency(rpm, engine = 'piston') {
  if (engine === 'jet') return jetFanHz(rpm);
  return pistonFiringHz(rpm);
}

export function engineGain(throttle, airspeed, active) {
  if (!active) return 0;
  const fraction = clamp01(throttle);
  const speed = Math.min(1, Math.max(0, airspeed) / 90);
  return Math.min(0.055, 0.01 + 0.028 * fraction + 0.012 * speed);
}

export function afterburnerOpen(throttle, military) {
  if (military == null) return false;
  return clamp01(throttle) > military;
}

export function windGain(airspeed, active) {
  if (!active) return 0;
  const speed = Math.max(0, airspeed);
  if (speed < 12) return 0;
  return Math.min(0.045, ((speed - 12) / 80) * 0.045);
}

function noiseBuffer(context) {
  const seconds = 1;
  const noise = context.createBuffer(1, context.sampleRate * seconds, context.sampleRate);
  const data = noise.getChannelData(0);
  for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;
  return noise;
}

function exhaustWave(context) {
  const real = new Float32Array(12);
  const imag = new Float32Array(12);
  const weights = [0, 1, 0.55, 0.32, 0.2, 0.12, 0.08, 0.05, 0.03, 0.02, 0.015, 0.01];
  for (let n = 1; n < weights.length; n += 1) imag[n] = weights[n];
  return context.createPeriodicWave(real, imag, { disableNormalization: false });
}

export function createFlightAudio() {
  let context = null;
  let nodes = null;
  let last = {
    active: false,
    engineGain: 0,
    windGain: 0,
    rpm: 0,
    frequency: 0,
    engine: 'piston',
    cutoff: 0,
    lope: 0,
  };

  function ensure() {
    const AudioContext = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!AudioContext) return false;
    if (context && nodes) return true;
    context = new AudioContext();
    const pulse = context.createOscillator();
    pulse.setPeriodicWave(exhaustWave(context));
    const body = context.createOscillator();
    body.type = 'triangle';
    const bark = context.createOscillator();
    bark.type = 'square';
    const pulseGain = context.createGain();
    const bodyGain = context.createGain();
    const barkGain = context.createGain();
    pulseGain.gain.value = 0.62;
    bodyGain.gain.value = 0.34;
    barkGain.gain.value = 0.06;
    const filter = context.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.value = 0.7;
    const prop = context.createBufferSource();
    prop.buffer = noiseBuffer(context);
    prop.loop = true;
    const propFilter = context.createBiquadFilter();
    propFilter.type = 'highpass';
    propFilter.frequency.value = 700;
    const propGain = context.createGain();
    const lope = context.createOscillator();
    lope.type = 'sine';
    const lopeDepth = context.createGain();
    const pistonGain = context.createGain();
    pistonGain.gain.value = 0;
    pulse.connect(pulseGain);
    body.connect(bodyGain);
    bark.connect(barkGain);
    pulseGain.connect(filter);
    bodyGain.connect(filter);
    barkGain.connect(filter);
    prop.connect(propFilter);
    propFilter.connect(propGain);
    propGain.connect(filter);
    filter.connect(pistonGain);
    lope.connect(lopeDepth);
    lopeDepth.connect(pistonGain.gain);
    pistonGain.connect(context.destination);

    const fan = context.createOscillator();
    fan.type = 'sine';
    const fanGain = context.createGain();
    fanGain.gain.value = 0.35;
    const blade = context.createOscillator();
    blade.type = 'sine';
    const bladeGain = context.createGain();
    bladeGain.gain.value = 0.1;
    const rush = context.createBufferSource();
    rush.buffer = noiseBuffer(context);
    rush.loop = true;
    const rushFilter = context.createBiquadFilter();
    rushFilter.type = 'bandpass';
    rushFilter.Q.value = 0.8;
    const rushGain = context.createGain();
    rushGain.gain.value = 0.55;
    const jetGain = context.createGain();
    jetGain.gain.value = 0;
    fan.connect(fanGain);
    blade.connect(bladeGain);
    fanGain.connect(jetGain);
    bladeGain.connect(jetGain);
    rush.connect(rushFilter);
    rushFilter.connect(rushGain);
    rushGain.connect(jetGain);
    jetGain.connect(context.destination);

    const wind = context.createBufferSource();
    wind.buffer = noiseBuffer(context);
    wind.loop = true;
    const windFilter = context.createBiquadFilter();
    windFilter.type = 'lowpass';
    const windGain = context.createGain();
    windGain.gain.value = 0;
    wind.connect(windFilter);
    windFilter.connect(windGain);
    windGain.connect(context.destination);

    pulse.start();
    body.start();
    bark.start();
    prop.start();
    lope.start();
    fan.start();
    blade.start();
    rush.start();
    wind.start();
    nodes = {
      pulse, body, bark, filter, propGain, lope, lopeDepth, pistonGain,
      fan, blade, rushFilter, jetGain, windFilter, windGain,
    };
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
      burner = false,
    } = {}) {
      const burning = Boolean(burner) && engineKind === 'jet';
      const nextEngine = engineGain(throttle, airspeed, active) * (burning ? 1.45 : 1);
      const nextWind = windGain(airspeed, active);
      const piston = engineKind !== 'jet';
      const frequency = engineFrequency(rpm, piston ? 'piston' : 'jet');
      const cutoff = piston
        ? pistonCutoff(throttle, rpm)
        : jetRushHz(throttle) + (burning ? 700 : 0);
      const lopeAmount = piston ? pistonLope(throttle) : 0;
      last = {
        active: Boolean(active),
        engineGain: nextEngine,
        windGain: nextWind,
        rpm,
        frequency,
        engine: piston ? 'piston' : 'jet',
        cutoff,
        lope: lopeAmount,
        ready: Boolean(nodes),
      };
      if (!active && !context) return last;
      try {
        if (!ensure()) return last;
        if (context.state === 'suspended') context.resume();
        const firing = pistonFiringHz(piston ? rpm : 700);
        nodes.pulse.frequency.value = firing;
        nodes.body.frequency.value = firing * 0.5;
        nodes.bark.frequency.value = firing * 2;
        nodes.filter.frequency.value = piston ? cutoff : 1000;
        nodes.propGain.gain.value = piston ? Math.min(0.35, firing / 140) : 0;
        nodes.lope.frequency.value = 2.4 + Math.min(6, firing / 18);
        nodes.lopeDepth.gain.value = piston && nextEngine > 0 ? lopeAmount * nextEngine : 0;
        nodes.pistonGain.gain.value = piston ? nextEngine : 0;
        nodes.fan.frequency.value = piston ? 140 : frequency;
        nodes.blade.frequency.value = (piston ? 140 : frequency) * 2;
        nodes.rushFilter.frequency.value = piston ? 400 : cutoff;
        nodes.jetGain.gain.value = piston ? 0 : nextEngine;
        nodes.windGain.gain.value = nextWind;
        nodes.windFilter.frequency.value = 500 + Math.min(1800, Math.max(0, airspeed) * 8);
      } catch {
        nodes = null;
      }
      last.ready = Boolean(nodes);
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
