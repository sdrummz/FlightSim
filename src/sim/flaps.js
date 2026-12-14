// Flaps cycle clean, then takeoff, then landing, then clean again.

export const FLAP_ORDER = ['clean', 'takeoff', 'landing'];

export function cycleFlaps(current = 'clean') {
  const index = FLAP_ORDER.indexOf(current);
  const next = index < 0 ? 0 : (index + 1) % FLAP_ORDER.length;
  return FLAP_ORDER[next];
}

export function flapSetting(aircraft, flaps = 'clean') {
  return aircraft.flaps?.[flaps] ?? aircraft.flaps?.clean ?? { cl: 0, cd: 0, cm: 0 };
}
