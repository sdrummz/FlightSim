import { add, cross, scale, sub } from '../math/vec3.js';
import { multiply, normalize } from '../math/quat.js';
import { bodyToNed } from './frames.js';
import { deriv } from './eom.js';
import { observeGround } from '../game/landing.js';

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

export function step(state, dt, inputs = {}, world = null) {
  const next = integrate(state, deriv(state, inputs, world), dt);
  return observeGround(state, next, inputs, world);
}
