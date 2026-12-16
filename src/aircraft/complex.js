// Complex single. Heavier and cleaner than the trainer, with retractable gear.
// Clean stall is about 62 knots. Landing stall is about 55 knots.
// Cruise is about 165 knots near 8,000 ft.

const KNOT = 0.514444;
const wingArea = 16.3;
const wingSpan = 11.2;
const meanChord = wingArea / wingSpan;
const cl0 = 0.08;
const clAlpha = 4.9;
const clMax = 1.4;
const alphaStall = (clMax - cl0) / clAlpha;

export const complex = {
  id: 'complex',
  name: 'Complex',
  mass: 1450,
  inertia: { x: 2400, y: 3800, z: 5200 },
  wingArea,
  wingSpan,
  meanChord,
  cl0,
  clAlpha,
  clMax,
  alphaStall,
  clElevator: -0.34,
  clQ: 3.4,
  cd0: 0.024,
  inducedDrag: 0.044,
  cdGear: 0.02,
  cm0: 0.025,
  cmAlpha: -0.58,
  // Enough to rotate and to reach a 1G stall. A held stick is
  // limited by pitchHold, not by this moment.
  cmElevator: 0.48,
  cmQ: -12,
  cmQQ: -8000,
  pitchSchedule: 38,
  pitchHold: 16 * Math.PI / 180,
  cmStall: -0.22,
  cyBeta: -0.48,
  cyRudder: 0.14,
  clBeta: -0.1,
  clAileron: 0.13,
  clRudder: 0.012,
  clP: -0.46,
  clR: 0.07,
  cnBeta: 0.085,
  cnAileron: -0.018,
  cnRudder: 0.09,
  cnP: -0.035,
  cnR: -0.15,
  engine: 'piston',
  maxThrust: 4300,
  thrustFadeSpeed: 95,
  propTorque: 0.24,
  pFactor: 0.32,
  slipstream: 0.1,
  propInertia: 16,
  cruiseSpeed: 165 * KNOT,
  cruiseAltitude: 8000 * 0.3048,
  stallSpeed: 62 * KNOT,
  landingStallSpeed: 55 * KNOT,
  gearFixed: false,
  ignoreG: false,
  gLimit: 3.8,
  vne: 200 * KNOT,
  wingTipZ: 0.25,
  gear: {
    nose: { x: 1.7, y: 0, z: 1.35 },
    left: { x: -0.45, y: -1.35, z: 1.35 },
    right: { x: -0.45, y: 1.35, z: 1.35 },
  },
  flaps: {
    clean: { cl: 0, cd: 0, cm: 0 },
    takeoff: { cl: 0.15, cd: 0.018, cm: -0.03 },
    landing: { cl: 0.38, cd: 0.07, cm: -0.06 },
  },
};
