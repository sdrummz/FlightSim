// Light jet. The detent moves at once. In realistic mode the engines
// take about 1.7 seconds to catch up. Clean stall is about 95 knots.
// Landing stall is about 85 knots. Cruise is about 340 knots.

const KNOT = 0.514444;
const wingArea = 23.4;
const wingSpan = 13.5;
const meanChord = wingArea / wingSpan;
const cl0 = 0.02;
const clAlpha = 4.4;
const clMax = 1.4;
const alphaStall = (clMax - cl0) / clAlpha;

export const jet = {
  id: 'jet',
  name: 'Jet',
  mass: 4600,
  inertia: { x: 22000, y: 42000, z: 62000 },
  wingArea,
  wingSpan,
  meanChord,
  cl0,
  clAlpha,
  clMax,
  alphaStall,
  clElevator: -0.28,
  clQ: 3.1,
  cd0: 0.02,
  inducedDrag: 0.038,
  cdGear: 0.016,
  speedbrake: 0.035,
  cm0: 0.02,
  cmAlpha: -0.42,
  // Enough to rotate. A held stick seeks pitchHold instead of
  // trimming the wing past the stall.
  cmElevator: 0.45,
  cmQ: -9,
  cmQQ: -12000,
  pitchSchedule: 80,
  pitchHold: 14 * Math.PI / 180,
  cmStall: -0.16,
  cyBeta: -0.42,
  cyRudder: 0.1,
  clBeta: -0.08,
  clAileron: 0.1,
  clRudder: 0.008,
  clP: -0.42,
  clR: 0.05,
  cnBeta: 0.09,
  cnAileron: -0.01,
  cnRudder: 0.07,
  cnP: -0.02,
  cnR: -0.12,
  engine: 'jet',
  maxThrust: 12500,
  thrustFadeSpeed: 200,
  spoolTau: 1.7,
  cruiseSpeed: 340 * KNOT,
  cruiseAltitude: 8000 * 0.3048,
  stallSpeed: 95 * KNOT,
  landingStallSpeed: 85 * KNOT,
  gearFixed: false,
  ignoreG: false,
  gLimit: 3.6,
  vne: 380 * KNOT,
  wingTipZ: 0.15,
  gear: {
    nose: { x: 3.1, y: 0, z: 1.55 },
    left: { x: -0.55, y: -1.55, z: 1.55 },
    right: { x: -0.55, y: 1.55, z: 1.55 },
  },
  flaps: {
    clean: { cl: 0, cd: 0, cm: 0 },
    takeoff: { cl: 0.14, cd: 0.015, cm: -0.02 },
    landing: { cl: 0.36, cd: 0.05, cm: -0.045 },
  },
};
