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
  // On the centerline, behind the middle of each windshield.
  // The trainer sits under the high wing, the complex in the bubble,
  // the jet farther forward over the long nose.
  trainer: { x: 0.36, y: 0, z: -0.56 },
  complex: { x: 0.48, y: 0, z: -0.50 },
  jet: { x: 1.22, y: 0, z: -0.50 },
  fighter: { x: 1.35, y: 0, z: -0.42 },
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
  if (!chase.position || !chase.anchor) {
    chase.position = target.position;
    chase.look = target.look;
    chase.anchor = { ...state.position };
  } else {
    // Carry the camera with the airplane first. The spring then eases only
    // the viewing offset, so a long frame cannot leave the camera behind
    // and then catch up as a lunge.
    const dx = state.position.x - chase.anchor.x;
    const dy = state.position.y - chase.anchor.y;
    const dz = state.position.z - chase.anchor.z;
    chase.anchor = { ...state.position };
    chase.position = {
      x: chase.position.x + dx,
      y: chase.position.y + dy,
      z: chase.position.z + dz,
    };
    chase.look = {
      x: chase.look.x + dx,
      y: chase.look.y + dy,
      z: chase.look.z + dz,
    };
    const follow = 1 - Math.exp(-Math.min(Math.max(dt, 0), 0.05) * 3.4);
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
