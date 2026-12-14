import { fromAxisAngle } from '../math/quat.js';
import { atmosphere } from './atmosphere.js';
import { GRAVITY } from './eom.js';
import { longitudinalForces } from './aero.js';
import { engineThrust, nearestDetent } from './propulsion.js';
import { bodyToNed } from './frames.js';
import { createState } from './state.js';

// Wings-level trim at a target speed.
// Angle of attack and elevator are solved so lift balances weight and
// pitching moment is zero. Thrust is the value that holds that speed.
// The nearest 0-10 detent is reported beside that continuous thrust.

function gearDownFor(aircraft, flaps, gearDown) {
  if (gearDown !== undefined) return gearDown;
  if (aircraft.gearFixed !== false) return true;
  return flaps !== 'clean';
}

function sample(aircraft, speed, altitude, alpha, elevator, thrustFraction, flaps = 'clean', gearDown = true) {
  const attitude = fromAxisAngle({ x: 0, y: 1, z: 0 }, alpha);
  const state = createState({
    position: { x: 0, y: 0, z: -altitude },
    velocity: {
      x: speed * Math.cos(alpha),
      y: 0,
      z: speed * Math.sin(alpha),
    },
    attitude,
    mass: aircraft.mass,
    inertia: aircraft.inertia,
    aircraft,
  });
  const forces = longitudinalForces(state, aircraft, {
    elevator,
    thrust: thrustFraction,
    flaps,
    gearDown,
    aileron: 0,
    rudder: 0,
  });
  const ned = bodyToNed(attitude, forces.force);
  return { state, forces, ned, attitude };
}

function elevatorForZeroMoment(aircraft, speed, altitude, alpha, flaps, gearDown) {
  const zero = sample(aircraft, speed, altitude, alpha, 0, 0, flaps, gearDown);
  const unit = sample(aircraft, speed, altitude, alpha, 0.2, 0, flaps, gearDown);
  const slope = (unit.forces.cm - zero.forces.cm) / 0.2;
  if (Math.abs(slope) < 1e-8) return 0;
  return -zero.forces.cm / slope;
}

function thrustFractionForBalance(aircraft, speed, altitude, alpha, elevator, flaps, gearDown) {
  const air = atmosphere(altitude);
  const full = engineThrust(aircraft, 1, speed, air.density, null);
  if (full <= 0) return 0;

  const idle = sample(aircraft, speed, altitude, alpha, elevator, 0, flaps, gearDown);
  // Horizontal force in NED should cancel. Thrust is along body x.
  const thrustNed = bodyToNed(idle.attitude, { x: full, y: 0, z: 0 });
  if (Math.abs(thrustNed.x) < 1e-6) return 0;
  const fraction = -idle.ned.x / thrustNed.x;
  return Math.max(0, Math.min(1.5, fraction));
}

function verticalResidual(aircraft, speed, altitude, alpha, flaps, gearDown) {
  const elevator = elevatorForZeroMoment(aircraft, speed, altitude, alpha, flaps, gearDown);
  const thrust = thrustFractionForBalance(aircraft, speed, altitude, alpha, elevator, flaps, gearDown);
  const flown = sample(aircraft, speed, altitude, alpha, elevator, Math.min(1, thrust), flaps, gearDown);
  const weight = aircraft.mass * GRAVITY;
  // Downward NED force should be zero in level flight. Gravity is not included
  // in the aerodynamic force, so the residual is aero+thrust down force plus weight? 
  // NED z is down. Lift produces negative body z, which at small pitch is upward,
  // so ned.z is negative when lift supports the airplane. Equilibrium:
  // ned.z + weight = 0, because gravity adds +weight in the down direction.
  return {
    residual: flown.ned.z + weight,
    elevator,
    thrust,
    forces: flown.forces,
  };
}

export function trim(aircraft, speed, altitude, flaps = 'clean', gearDown = gearDownFor(aircraft, flaps)) {
  let low = -2 * Math.PI / 180;
  let high = aircraft.alphaStall - 0.5 * Math.PI / 180;
  let best = null;

  for (let i = 0; i < 48; i += 1) {
    const alpha = 0.5 * (low + high);
    const trial = verticalResidual(aircraft, speed, altitude, alpha, flaps, gearDown);
    best = { alpha, ...trial };
    // More angle of attack increases lift, which makes ned.z more negative,
    // so the residual falls as alpha rises.
    if (trial.residual > 0) low = alpha;
    else high = alpha;
  }

  const alpha = best.alpha;
  const elevator = best.elevator;
  const thrustFraction = Math.max(0, Math.min(1, best.thrust));
  const air = atmosphere(altitude);
  const thrust = engineThrust(aircraft, thrustFraction, speed, air.density, null);
  const detent = nearestDetent(aircraft, thrust, speed, air.density);
  const attitude = fromAxisAngle({ x: 0, y: 1, z: 0 }, alpha);

  const state = createState({
    position: { x: 0, y: 0, z: -altitude },
    velocity: {
      x: speed * Math.cos(alpha),
      y: 0,
      z: speed * Math.sin(alpha),
    },
    attitude,
    mass: aircraft.mass,
    inertia: { ...aircraft.inertia },
    aircraft,
    engineSpool: thrustFraction,
    controls: {
      elevator,
      elevatorTrim: elevator,
      thrust: thrustFraction,
      detent,
      flaps,
      gearDown,
      aileron: 0,
      rudder: 0,
      brakes: 0,
    },
  });

  return {
    alpha,
    elevator,
    thrust: thrustFraction,
    thrustNewtons: thrust,
    detent,
    speed,
    altitude,
    pitch: alpha,
    state,
    residual: best.residual,
    moment: best.forces.cm,
    flaps,
  };
}
