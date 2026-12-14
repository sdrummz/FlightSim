// Conventions
//
// World frame is north-east-down: x north, y east, z down.
// Body frame is x forward, y right, z down.
// The attitude quaternion rotates body vectors into NED. It is a Hamilton
// quaternion, scalar first, and rotate(q, v) applies q * v * conjugate(q).
// Angular velocity is in body axes: p about x (roll), q about y (pitch),
// r about z (yaw).
//
// Positive pitch rate turns the nose toward body -z. With z down, that raises
// the nose. Positive yaw rate turns the nose toward body +y, which is right,
// so heading increases from north toward east.
//
// Control signs are stored as pilot intent:
// positive pitch command is stick back and must pitch the nose up;
// positive roll command is stick right and must roll right;
// positive rudder must yaw the nose right.
// Positive elevator is stick back, which raises the nose.
// Positive aileron is stick right, which rolls right.
// Positive rudder yaws the nose right.

import { cross, scale, add, sub } from '../math/vec3.js';
import { nedToBody } from './frames.js';
import { longitudinalForces } from './aero.js';
import { gearForces } from './ground.js';
import { fidelityOf } from './fidelity.js';
import { weathervaneMoment } from './wind.js';

export const GRAVITY = 9.80665;

export function gravityNed(mass) {
  return { x: 0, y: 0, z: mass * GRAVITY };
}

// Pure derivative. Without an aircraft the body is gravity only.
// With an aircraft, lift, drag, side force, pitch, roll, and yaw moments,
// and piston thrust are added.
// specificForce is F/m + g_body, the part of the body acceleration that does not
// depend on the current angular velocity. The integrator subtracts omega × V
// after the rates have been updated.
export function deriv(state, inputs = {}, world = null) {
  const aircraft = inputs.aircraft ?? state.aircraft ?? null;
  const aero = aircraft ? longitudinalForces(state, aircraft, inputs, world) : null;
  const applied = inputs.force ?? { x: 0, y: 0, z: 0 };
  const gear = aircraft && world ? gearForces(state, aircraft, inputs, world) : null;
  const force = aero
    ? { x: applied.x + aero.force.x, y: applied.y + aero.force.y, z: applied.z + aero.force.z }
    : { ...applied };
  const appliedMoment = inputs.moment ?? { x: 0, y: 0, z: 0 };
  const moment = aero
    ? {
      x: appliedMoment.x + aero.moment.x,
      y: appliedMoment.y + aero.moment.y,
      z: appliedMoment.z + aero.moment.z,
    }
    : { ...appliedMoment };
  if (gear) {
    force.x += gear.force.x;
    force.y += gear.force.y;
    force.z += gear.force.z;
    moment.x += gear.moment.x;
    moment.y += gear.moment.y;
    moment.z += gear.moment.z;
    if (gear.weightOnWheels && fidelityOf(inputs, state).weathervane) {
      moment.z += weathervaneMoment(state, world);
    }
  }
  const gravityBody = nedToBody(state.attitude, { x: 0, y: 0, z: GRAVITY });
  const specificForce = add(scale(force, 1 / state.mass), gravityBody);

  const { omega, inertia } = state;
  const angularMomentum = {
    x: inertia.x * omega.x,
    y: inertia.y * omega.y,
    z: inertia.z * omega.z,
  };
  const gyro = cross(omega, angularMomentum);
  const omegaDot = {
    x: (moment.x - gyro.x) / inertia.x,
    y: (moment.y - gyro.y) / inertia.y,
    z: (moment.z - gyro.z) / inertia.z,
  };

  return { specificForce, omegaDot, gravityBody, aero, force, moment, gear };
}

export function bodyAcceleration(state, rates, omega = state.omega) {
  return sub(rates.specificForce, cross(omega, state.velocity));
}
