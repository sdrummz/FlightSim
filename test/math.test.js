import assert from 'node:assert/strict';
import test from 'node:test';
import { cross, dot, normalize } from '../src/math/vec3.js';
import { fromAxisAngle, length, multiply, normalize as normalizeQuat, rotate } from '../src/math/quat.js';

test('dot and cross follow the right-hand basis', () => {
  const i = { x: 1, y: 0, z: 0 };
  const j = { x: 0, y: 1, z: 0 };
  const k = cross(i, j);
  assert.equal(dot(i, j), 0);
  assert.ok(Math.abs(k.x) < 1e-12);
  assert.ok(Math.abs(k.y) < 1e-12);
  assert.ok(Math.abs(k.z - 1) < 1e-12);
});

test('normalize preserves direction', () => {
  const n = normalize({ x: 3, y: 0, z: 0 });
  assert.ok(Math.abs(n.x - 1) < 1e-12);
  assert.equal(n.y, 0);
  assert.equal(n.z, 0);
});

test('a +90 degree rotation about Y takes +X to -Z', () => {
  const q = fromAxisAngle({ x: 0, y: 1, z: 0 }, Math.PI / 2);
  const turned = rotate(q, { x: 1, y: 0, z: 0 });
  assert.ok(Math.abs(turned.x) < 1e-10);
  assert.ok(Math.abs(turned.y) < 1e-10);
  assert.ok(Math.abs(turned.z + 1) < 1e-10);
  assert.ok(Math.abs(length(q) - 1) < 1e-12);
});

test('quaternion multiply keeps a unit norm', () => {
  const pitch = fromAxisAngle({ x: 0, y: 1, z: 0 }, 0.4);
  const yaw = fromAxisAngle({ x: 0, y: 0, z: 1 }, -0.7);
  const combined = normalizeQuat(multiply(yaw, pitch));
  assert.ok(Math.abs(length(combined) - 1) < 1e-12);
});
