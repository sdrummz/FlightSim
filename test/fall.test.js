import assert from 'node:assert/strict';
import test from 'node:test';
import { fromAxisAngle, length } from '../src/math/quat.js';
import { FIXED_DT } from '../src/loop.js';
import { GRAVITY, deriv } from '../src/sim/eom.js';
import { altitudeOf, bodyToNed, headingOf, nedToBody, pitchOf } from '../src/sim/frames.js';
import { step } from '../src/sim/integrate.js';
import { createState } from '../src/sim/state.js';

function advance(state, seconds, inputs = {}) {
  const steps = Math.round(seconds / FIXED_DT);
  let next = state;
  for (let i = 0; i < steps; i += 1) next = step(next, FIXED_DT, inputs);
  return { state: next, seconds: steps * FIXED_DT };
}

function near(actual, expected, tolerance, message) {
  assert.ok(
    Math.abs(actual - expected) <= tolerance,
    `${message}: ${actual} vs ${expected}`,
  );
}

test('body and NED conversions invert each other', () => {
  const attitude = fromAxisAngle({ x: 0, y: 1, z: 0 }, 0.4);
  const body = { x: 3, y: -1, z: 2 };
  const ned = bodyToNed(attitude, body);
  const back = nedToBody(attitude, ned);
  near(back.x, body.x, 1e-12, 'x');
  near(back.y, body.y, 1e-12, 'y');
  near(back.z, body.z, 1e-12, 'z');
});

test('identity attitude lines body axes up with NED', () => {
  const state = createState();
  const north = bodyToNed(state.attitude, { x: 1, y: 0, z: 0 });
  near(north.x, 1, 1e-12, 'north');
  near(headingOf(state.attitude), 0, 1e-12, 'heading');
  near(pitchOf(state.attitude), 0, 1e-12, 'pitch');
});

test('free fall from rest matches one half g t squared', () => {
  const startAltitude = 1000;
  const start = createState({ position: { x: 0, y: 0, z: -startAltitude } });
  const { state, seconds } = advance(start, 2);
  const loss = startAltitude - altitudeOf(state.position);
  const expected = 0.5 * GRAVITY * seconds * seconds;
  const relative = Math.abs(loss - expected) / expected;
  assert.ok(relative < 0.005, `relative altitude error ${relative}`);
  near(state.position.x, 0, 1e-9, 'north drift');
  near(state.position.y, 0, 1e-9, 'east drift');
  assert.ok(loss > 0, 'altitude decreases');
});

test('a pitched brick keeps its attitude while it falls', () => {
  const pitch = 25 * Math.PI / 180;
  const attitude = fromAxisAngle({ x: 0, y: 1, z: 0 }, pitch);
  const start = createState({
    position: { x: 10, y: -4, z: -800 },
    attitude,
  });
  const { state, seconds } = advance(start, 2);
  near(state.attitude.w, attitude.w, 1e-12, 'w');
  near(state.attitude.x, attitude.x, 1e-12, 'x');
  near(state.attitude.y, attitude.y, 1e-12, 'y');
  near(state.attitude.z, attitude.z, 1e-12, 'z');
  near(pitchOf(state.attitude), pitch, 1e-9, 'pitch held');

  const loss = 800 - altitudeOf(state.position);
  const expected = 0.5 * GRAVITY * seconds * seconds;
  assert.ok(Math.abs(loss - expected) / expected < 0.005, 'pitched fall distance');

  const velocityNed = bodyToNed(state.attitude, state.velocity);
  near(velocityNed.x, 0, 1e-8, 'ned north speed');
  near(velocityNed.y, 0, 1e-8, 'ned east speed');
  assert.ok(velocityNed.z > 0, 'ned speed is downward');
  near(state.position.x, 10, 1e-7, 'north held');
  near(state.position.y, -4, 1e-7, 'east held');
});

test('a pitched brick with pitch rate matches the quaternion check in the world', () => {
  const pitch = 15 * Math.PI / 180;
  const rate = 10 * Math.PI / 180 / 2;
  const start = createState({
    position: { x: 0, y: 0, z: -500 },
    attitude: fromAxisAngle({ x: 0, y: 1, z: 0 }, pitch),
    omega: { x: 0, y: rate, z: 0 },
  });
  const falling = advance(start, 2).state;

  const still = createState({
    attitude: fromAxisAngle({ x: 0, y: 1, z: 0 }, pitch),
    omega: { x: 0, y: rate, z: 0 },
  });
  // Same rates, held in place only for comparison of attitude.
  let reference = still;
  const steps = Math.round(2 / FIXED_DT);
  for (let i = 0; i < steps; i += 1) {
    reference = step(reference, FIXED_DT);
    reference = {
      ...reference,
      position: { ...still.position },
      velocity: { x: 0, y: 0, z: 0 },
    };
  }

  near(falling.attitude.w, reference.attitude.w, 1e-9, 'attitude w');
  near(falling.attitude.x, reference.attitude.x, 1e-9, 'attitude x');
  near(falling.attitude.y, reference.attitude.y, 1e-9, 'attitude y');
  near(falling.attitude.z, reference.attitude.z, 1e-9, 'attitude z');
  near(pitchOf(falling.attitude), pitch + rate * 2, 2e-3, 'world pitch');
  assert.ok(pitchOf(falling.attitude) > pitch, 'nose rises while falling');
  near(length(falling.attitude), 1, 1e-12, 'norm');
  assert.ok(altitudeOf(falling.position) < 500, 'still falling');
});

test('identity attitude with positive pitch rate raises the nose to 10 degrees', () => {
  const target = 10 * Math.PI / 180;
  const rate = target / 2;
  const start = createState({ omega: { x: 0, y: rate, z: 0 } });
  const { state } = advance(start, 2);
  const pitch = pitchOf(state.attitude);
  assert.ok(pitch > 0, 'nose rises');
  near(pitch, target, 2e-3, 'pitch reaches 10 degrees');
  near(headingOf(state.attitude), 0, 1e-8, 'heading stays north');
  near(length(state.attitude), 1, 1e-12, 'norm');
});

test('positive yaw increases heading from north toward east', () => {
  const rate = 10 * Math.PI / 180 / 2;
  const start = createState({ omega: { x: 0, y: 0, z: rate } });
  const { state } = advance(start, 2);
  const heading = headingOf(state.attitude);
  assert.ok(heading > 0, 'heading moves toward east');
  near(heading, rate * 2, 2e-3, 'heading reaches 10 degrees');
  near(pitchOf(state.attitude), 0, 1e-8, 'pitch stays level');
  near(length(state.attitude), 1, 1e-12, 'norm');
});

test('quaternion norm stays 1 through a tumbling fall', () => {
  let state = createState({
    attitude: fromAxisAngle({ x: 1, y: 0, z: 0 }, 0.3),
    omega: { x: 0.4, y: -0.2, z: 0.7 },
    inertia: { x: 2, y: 3, z: 4 },
  });
  for (let i = 0; i < 480; i += 1) {
    state = step(state, FIXED_DT);
    near(length(state.attitude), 1, 1e-12, `norm at step ${i}`);
  }
});

test('gravity derivative is a pure function of the current state', () => {
  const state = createState({ velocity: { x: 1, y: 2, z: 3 } });
  const before = JSON.stringify(state);
  const rates = deriv(state, {}, null);
  assert.equal(JSON.stringify(state), before);
  near(rates.gravityBody.z, GRAVITY, 1e-12, 'body gravity at identity');
  near(rates.omegaDot.x, 0, 1e-12, 'no roll moment');
});
