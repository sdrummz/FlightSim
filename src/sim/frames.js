import { conjugate, rotate } from '../math/quat.js';

// NED world and body frames.
// NED: x north, y east, z down. Altitude is the negation of the down position.
// Body: x forward, y right, z down.
// The attitude quaternion rotates a body vector into NED.

export function bodyToNed(attitude, vector) {
  return rotate(attitude, vector);
}

export function nedToBody(attitude, vector) {
  return rotate(conjugate(attitude), vector);
}

export function altitudeOf(position) {
  return -position.z;
}

export function noseInNed(attitude) {
  return bodyToNed(attitude, { x: 1, y: 0, z: 0 });
}

// Heading is the nose direction in the north-east plane.
// Zero is north, and the angle increases from north toward east.
export function headingOf(attitude) {
  const nose = noseInNed(attitude);
  return Math.atan2(nose.y, nose.x);
}

// Pitch is positive when the nose is above the horizon.
export function pitchOf(attitude) {
  const nose = noseInNed(attitude);
  return Math.atan2(-nose.z, Math.hypot(nose.x, nose.y));
}

// Bank is positive when the right wing is down.
export function bankOf(attitude) {
  const right = bodyToNed(attitude, { x: 0, y: 1, z: 0 });
  const down = bodyToNed(attitude, { x: 0, y: 0, z: 1 });
  return Math.atan2(right.z, down.z);
}
