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
  const command = clamp01(fraction);
  if (command === 0) return 0;
  const sigma = Math.max(0, density / SEA_LEVEL_DENSITY);
  const speed = Math.max(0, airspeed);
  const fade = 1 / (1 + speed / aircraft.thrustFadeSpeed);
  return aircraft.maxThrust * command * sigma ** 0.7 * fade;
}

export function nearestDetent(aircraft, thrust, airspeed, density) {
  const full = pistonThrust(aircraft, 1, airspeed, density);
  if (full <= 0) return 0;
  const detent = Math.round((thrust / full) * 10);
  return Math.max(0, Math.min(10, detent));
}

function clamp01(value) {
  return Math.max(0, Math.min(1, value));
}
