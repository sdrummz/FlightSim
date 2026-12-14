import { SEA_LEVEL_DENSITY } from './atmosphere.js';

// Piston thrust: full at zero speed, fading toward cruise, scaled by
// density ratio to about the 0.7 power. Detent 0 is zero thrust.
// A debug thrust fraction in 0..1 is accepted until the lever exists.

export function thrustFraction(inputs = {}, state = {}) {
  if (inputs.thrust != null) return clamp01(inputs.thrust);
  if (inputs.detent != null) return clamp01(inputs.detent / 10);
  if (state.controls?.thrust != null) return clamp01(state.controls.thrust);
  if (state.controls?.detent != null) return clamp01(state.controls.detent / 10);
  return 0;
}

export function pistonThrust(aircraft, fraction, airspeed, density) {
  return engineThrust({ ...aircraft, engine: 'piston' }, fraction, airspeed, density, null);
}

export function engineThrust(aircraft, fraction, airspeed, density, fidelity = null) {
  const command = clamp01(fraction);
  if (command === 0) return 0;
  const sigma = Math.max(0, density / SEA_LEVEL_DENSITY);
  const exponent = fidelity?.densityExponent ?? 0.7;
  const densityScale = sigma ** exponent;
  if (aircraft.engine === 'jet') return aircraft.maxThrust * command * densityScale;
  const speed = Math.max(0, airspeed);
  const fade = 1 / (1 + speed / aircraft.thrustFadeSpeed);
  return aircraft.maxThrust * command * densityScale * fade;
}

export function nextSpool(state, inputs, dt, command, fidelity) {
  if (!fidelity?.spool || (inputs.aircraft ?? state.aircraft)?.engine !== 'jet') return command;
  const aircraft = inputs.aircraft ?? state.aircraft;
  const current = state.engineSpool ?? 0;
  const tau = aircraft.spoolTau ?? 1.7;
  const step = Math.max(0, dt);
  return current + (command - current) * (1 - Math.exp(-step / tau));
}

export function nearestDetent(aircraft, thrust, airspeed, density) {
  const full = engineThrust(aircraft, 1, airspeed, density, null);
  if (full <= 0) return 0;
  const detent = Math.round((thrust / full) * 10);
  return Math.max(0, Math.min(10, detent));
}

function clamp01(value) {
  return Math.max(0, Math.min(1, value));
}
