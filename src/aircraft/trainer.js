// Trainer coefficients for normal-mode longitudinal flight.
// Mass is about 1110 kg. Clean stall is about 53 knots at sea level.
// Control values are pilot intent: positive elevator is stick back.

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
  cmElevator: 1.15,
  cmQ: -14,
  cmStall: -0.18,
  maxThrust: 3200,
  thrustFadeSpeed: 78,
  cruiseSpeed: 120 * 0.514444,
  cruiseAltitude: 8000 * 0.3048,
  stallSpeed: 53 * 0.514444,
  flaps: {
    clean: { cl: 0, cd: 0, cm: 0 },
    takeoff: { cl: 0.35, cd: 0.02, cm: -0.04 },
    landing: { cl: 0.7, cd: 0.07, cm: -0.08 },
  },
};
