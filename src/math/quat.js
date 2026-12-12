import { normalize as normalizeVec } from './vec3.js';

// Unit quaternions, Hamilton product, scalar first: { w, x, y, z }.
// rotate() applies the right-handed rotation q * v * q⁻¹.

export function identity() {
  return { w: 1, x: 0, y: 0, z: 0 };
}

export function length(q) {
  return Math.hypot(q.w, q.x, q.y, q.z);
}

export function normalize(q) {
  const len = length(q);
  if (len === 0) return identity();
  return { w: q.w / len, x: q.x / len, y: q.y / len, z: q.z / len };
}

export function multiply(a, b) {
  return {
    w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z,
    x: a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y,
    y: a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x,
    z: a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w,
  };
}

export function fromAxisAngle(axis, radians) {
  const unit = normalizeVec(axis);
  const half = radians * 0.5;
  const s = Math.sin(half);
  return { w: Math.cos(half), x: unit.x * s, y: unit.y * s, z: unit.z * s };
}

export function rotate(q, v) {
  const qw = q.w;
  const qx = q.x;
  const qy = q.y;
  const qz = q.z;
  const tx = 2 * (qy * v.z - qz * v.y);
  const ty = 2 * (qz * v.x - qx * v.z);
  const tz = 2 * (qx * v.y - qy * v.x);
  return {
    x: v.x + qw * tx + (qy * tz - qz * ty),
    y: v.y + qw * ty + (qz * tx - qx * tz),
    z: v.z + qw * tz + (qx * ty - qy * tx),
  };
}

export function conjugate(q) {
  return { w: q.w, x: -q.x, y: -q.y, z: -q.z };
}
