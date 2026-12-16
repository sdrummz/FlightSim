// Light fighter. The same coefficient model as the other three airplanes.
// Detents are linear: 0 through 8 are military power, 9 and 10 are
// afterburner, so full thrust is the afterburner rating and eight tenths
// of it is dry. Wave drag rises past the critical Mach number, which keeps
// full afterburner from running away past the envelope.
// Clean stall is about 145 knots. Landing stall is about 128 knots.
// Cruise is 420 knots, well above the light jet.
// Pitch and roll damping are stiffer than on the slower airplanes. At
// fighter speed a trainer-sized Cmq lets the nose run through the stall,
// and the stall break then mushes the pull. The same gap in roll damping
// winds a full-stick roll through inverted before a split-S can start.

const KNOT = 0.514444;
const wingArea = 17.2;
const wingSpan = 8.2;
const meanChord = wingArea / wingSpan;
const cl0 = 0.02;
const clAlpha = 3.7;
const clMax = 1.2;
const alphaStall = (clMax - cl0) / clAlpha;

export const fighter = {
  id: 'fighter',
  name: 'Fighter',
  mass: 7000,
  inertia: { x: 9800, y: 52000, z: 56000 },
  wingArea,
  wingSpan,
  meanChord,
  cl0,
  clAlpha,
  clMax,
  alphaStall,
  clElevator: -0.22,
  clQ: 2.6,
  cd0: 0.018,
  inducedDrag: 0.11,
  waveDrag: 0.11,
  machCrit: 0.82,
  machBand: 0.13,
  cdGear: 0.018,
  speedbrake: 0.045,
  cm0: 0.015,
  cmAlpha: -0.48,
  cmElevator: 0.78,
  cmQ: -220,
  cmStall: -0.18,
  cyBeta: -0.38,
  cyRudder: 0.09,
  clBeta: -0.07,
  clAileron: 0.18,
  clRudder: 0.006,
  clP: -1.6,
  clR: 0.04,
  cnBeta: 0.14,
  cnAileron: -0.008,
  cnRudder: 0.06,
  cnP: -0.015,
  cnR: -0.3,
  engine: 'jet',
  maxThrust: 72000,
  military: 0.8,
  spoolTau: 1.05,
  cruiseSpeed: 420 * KNOT,
  cruiseAltitude: 2500,
  stallSpeed: 145 * KNOT,
  landingStallSpeed: 128 * KNOT,
  gearFixed: false,
  ignoreG: false,
  gLimit: 9,
  vne: 640 * KNOT,
  wingTipZ: 0.22,
  gear: {
    nose: { x: 2.4, y: 0, z: 1.25 },
    left: { x: -0.35, y: -1.15, z: 1.25 },
    right: { x: -0.35, y: 1.15, z: 1.25 },
  },
  flaps: {
    clean: { cl: 0, cd: 0, cm: 0 },
    takeoff: { cl: 0.12, cd: 0.014, cm: -0.015 },
    landing: { cl: 0.32, cd: 0.045, cm: -0.04 },
  },
};
