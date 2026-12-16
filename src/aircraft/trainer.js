// Trainer coefficients for normal-mode flight.
// Mass is about 1110 kg. Clean stall is about 53 knots at sea level.
// Control values are pilot intent:
// positive elevator is stick back, positive aileron is stick right,
// and positive rudder yaws the nose right.

const wingArea = 16.2;
const wingSpan = 11;
const meanChord = wingArea / wingSpan;
const cl0 = 0.1;
const clAlpha = 4.85;
const clMax = 1.48;
const alphaStall = (clMax - cl0) / clAlpha;

export const trainer = {
  id: 'trainer',
  name: 'Trainer',
  mass: 1110,
  inertia: { x: 1280, y: 1750, z: 2550 },
  wingArea,
  wingSpan,
  meanChord,
  cl0,
  clAlpha,
  clMax,
  alphaStall,
  clElevator: -0.32,
  clQ: 3.6,
  cd0: 0.032,
  inducedDrag: 0.048,
  cm0: 0.04,
  cmAlpha: -0.72,
  // Enough to rotate and to reach a 1G stall. The wings-level stick
  // does not use this raw: pitchHold parks the nose before the break.
  cmElevator: 0.72,
  cmQ: -14,
  cmQQ: -6000,
  // Metres per second. At this speed a full stick is the whole elevator.
  // Faster than this, the stick softens so a cruise hold does not zoom
  // through the stall. pitchHold is the wings-level attitude a full
  // stick seeks, in radians.
  pitchSchedule: 32,
  pitchHold: 18 * Math.PI / 180,
  cmStall: -0.18,
  cyBeta: -0.55,
  cyRudder: 0.12,
  clBeta: -0.09,
  clAileron: 0.16,
  clRudder: 0.012,
  clP: -0.48,
  clR: 0.08,
  cnBeta: 0.07,
  cnAileron: -0.012,
  cnRudder: 0.08,
  cnP: -0.03,
  cnR: -0.14,
  engine: 'piston',
  maxThrust: 3200,
  thrustFadeSpeed: 78,
  propTorque: 0.2,
  pFactor: 0.28,
  slipstream: 0.08,
  propInertia: 12,
  vne: 160 * 0.514444,
  cruiseSpeed: 120 * 0.514444,
  cruiseAltitude: 8000 * 0.3048,
  stallSpeed: 53 * 0.514444,
  gearFixed: true,
  ignoreG: true,
  wingTipZ: -0.65,
  gear: {
    nose: { x: 1.35, y: 0, z: 1.28 },
    left: { x: -0.55, y: -1.2, z: 1.28 },
    right: { x: -0.55, y: 1.2, z: 1.28 },
  },
  flaps: {
    clean: { cl: 0, cd: 0, cm: 0 },
    takeoff: { cl: 0.18, cd: 0.015, cm: -0.035 },
    landing: { cl: 0.32, cd: 0.055, cm: -0.07 },
  },
};
