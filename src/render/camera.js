import { normalize } from '../math/vec3.js';
import { bodyToNed, noseInNed } from '../sim/frames.js';

// Chase camera, damped behind the velocity vector, looking slightly ahead of the nose.
// The camera up follows the aircraft, so the horizon banks with the airplane.

function lerp(a, b, t) {
  return {
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
    z: a.z + (b.z - a.z) * t,
  };
}

export function createChase() {
  return { position: null, look: null, up: { x: 0, y: 0, z: -1 } };
}

export function chaseTarget(state) {
  const nose = noseInNed(state.attitude);
  const velocity = bodyToNed(state.attitude, state.velocity);
  const speed = Math.hypot(velocity.x, velocity.y, velocity.z);
  const behind = speed > 4 ? normalize(velocity) : normalize(nose);
  const up = bodyToNed(state.attitude, { x: 0, y: 0, z: -1 });
  return {
    position: {
      x: state.position.x - behind.x * 18 + up.x * 4.2,
      y: state.position.y - behind.y * 18 + up.y * 4.2,
      z: state.position.z - behind.z * 18 + up.z * 4.2,
    },
    look: {
      x: state.position.x + nose.x * 14,
      y: state.position.y + nose.y * 14,
      z: state.position.z + nose.z * 14,
    },
    up,
    behind,
  };
}

// Left seat, high enough to look over the glare shield. z is down.
// The trainer sits under a high wing, the complex in a bubble, the jet
// farther forward over a long nose.
const PILOT_EYES = {
  // Aft of the glare shield, close enough to the high wing that its leading edge
  // crosses the top of the windshield without filling the view.
  trainer: { x: 0.32, y: -0.30, z: -0.38 },
  complex: { x: 0.84, y: -0.22, z: -0.50 },
  jet: { x: 1.78, y: -0.26, z: -0.60 },
};

export const PILOT_EYE = PILOT_EYES.trainer;

export function pilotEye(aircraft) {
  return PILOT_EYES[aircraft?.id] ?? PILOT_EYE;
}

export function cockpitTarget(state) {
  const seat = pilotEye(state.aircraft);
  const lookBody = { x: seat.x + 16, y: seat.y, z: seat.z };
  const eye = bodyToNed(state.attitude, seat);
  const look = bodyToNed(state.attitude, lookBody);
  const up = bodyToNed(state.attitude, { x: 0, y: 0, z: -1 });
  return {
    position: {
      x: state.position.x + eye.x,
      y: state.position.y + eye.y,
      z: state.position.z + eye.z,
    },
    look: {
      x: state.position.x + look.x,
      y: state.position.y + look.y,
      z: state.position.z + look.z,
    },
    up,
  };
}

export function updateChase(chase, state, dt, world = null) {
  const target = chaseTarget(state);
  if (!chase.position) {
    chase.position = target.position;
    chase.look = target.look;
  } else {
    const follow = 1 - Math.exp(-Math.max(dt, 0) * 3.4);
    chase.position = lerp(chase.position, target.position, follow);
    chase.look = lerp(chase.look, target.look, follow);
  }
  chase.up = target.up;
  if (world?.height) {
    const ground = world.height(chase.position.x, chase.position.y);
    const altitude = -chase.position.z;
    if (altitude < ground + 1.6) chase.position = { ...chase.position, z: -(ground + 1.6) };
  }
  return chase;
}
