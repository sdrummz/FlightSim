import { add, cross, scale, sub } from '../math/vec3.js';
import { multiply, normalize } from '../math/quat.js';
import { observeGround } from '../game/landing.js';
import { bodyToNed } from './frames.js';
import { deriv, GRAVITY } from './eom.js';
import { fidelityOf } from './fidelity.js';
import { nextSpool, thrustFraction } from './propulsion.js';

function addScaled(a, b, s) {
  return add(a, scale(b, s));
}

// Semi-implicit Euler for the normal and arcade models.
// Angular velocity is updated first. Velocity then uses the new rates.
// The quaternion and the position then use the new velocity.
// The quaternion is normalized every step.
export function integrate(state, rates, dt) {
  const omega = addScaled(state.omega, rates.omegaDot, dt);

  const coriolis = cross(omega, state.velocity);
  const velocity = addScaled(state.velocity, sub(rates.specificForce, coriolis), dt);

  const omegaQuat = { w: 0, x: omega.x, y: omega.y, z: omega.z };
  const qDot = scaleQuat(multiply(state.attitude, omegaQuat), 0.5);
  const attitude = normalize({
    w: state.attitude.w + qDot.w * dt,
    x: state.attitude.x + qDot.x * dt,
    y: state.attitude.y + qDot.y * dt,
    z: state.attitude.z + qDot.z * dt,
  });

  const velocityNed = bodyToNed(attitude, velocity);
  const position = addScaled(state.position, velocityNed, dt);

  return {
    ...state,
    position,
    velocity,
    attitude,
    omega,
    inertia: { ...state.inertia },
  };
}

function scaleQuat(q, s) {
  return { w: q.w * s, x: q.x * s, y: q.y * s, z: q.z * s };
}

function average(a, b) {
  return {
    x: 0.5 * (a.x + b.x),
    y: 0.5 * (a.y + b.y),
    z: 0.5 * (a.z + b.z),
  };
}

// Realistic mode integrates the same derivative with Heun (RK2).
export function heun(state, dt, inputs, world) {
  const first = deriv(state, inputs, world);
  const predicted = integrate(state, first, dt);
  const second = deriv(predicted, inputs, world);
  return {
    rates: first,
    next: integrate(state, {
      specificForce: average(first.specificForce, second.specificForce),
      omegaDot: average(first.omegaDot, second.omegaDot),
    }, dt),
  };
}

export function step(state, dt, inputs = {}, world = null) {
  const fidelity = fidelityOf(inputs, state);
  const advanced = fidelity.integrator === 'heun'
    ? heun(state, dt, inputs, world)
    : { rates: deriv(state, inputs, world), next: null };
  const next = advanced.next ?? integrate(state, advanced.rates, dt);
  const command = thrustFraction(inputs, state);
  next.engineSpool = nextSpool(state, inputs, dt, command, fidelity);
  const mass = state.mass || 1;
  next.loadFactor = -(advanced.rates.force?.z ?? 0) / (mass * GRAVITY);
  return observeGround(state, next, inputs, world);
}
