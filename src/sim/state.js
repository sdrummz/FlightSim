import { identity } from '../math/quat.js';

// Flight state. Positions are NED meters relative to the world origin.
// Velocity and angular velocity are in body axes.
// omega.x is roll rate p, omega.y is pitch rate q, omega.z is yaw rate r.
// Inertia is the diagonal body tensor in kg·m², aligned with the body axes.

export function createState(overrides = {}) {
  const state = {
    position: { x: 0, y: 0, z: 0 },
    velocity: { x: 0, y: 0, z: 0 },
    attitude: identity(),
    omega: { x: 0, y: 0, z: 0 },
    mass: 1,
    inertia: { x: 1, y: 1, z: 1 },
  };
  return {
    ...state,
    ...overrides,
    position: { ...state.position, ...overrides.position },
    velocity: { ...state.velocity, ...overrides.velocity },
    attitude: { ...state.attitude, ...overrides.attitude },
    omega: { ...state.omega, ...overrides.omega },
    inertia: { ...state.inertia, ...overrides.inertia },
  };
}

export function cloneState(state) {
  return createState(state);
}
