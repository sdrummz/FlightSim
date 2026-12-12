import assert from 'node:assert/strict';
import test from 'node:test';
import { consumeSteps, FIXED_DT, MAX_FRAME_DT } from '../src/loop.js';

test('one fixed step consumes exactly one tick', () => {
  const out = consumeSteps(0, FIXED_DT);
  assert.equal(out.steps, 1);
  assert.ok(Math.abs(out.accumulator) < 1e-12);
});

test('a stalled frame is clamped before it is stepped', () => {
  const out = consumeSteps(0, 5);
  assert.equal(out.steps, Math.floor(MAX_FRAME_DT / FIXED_DT));
  assert.ok(out.accumulator >= 0);
  assert.ok(out.accumulator < FIXED_DT);
});

test('leftover time carries into the next frame', () => {
  const first = consumeSteps(0, FIXED_DT * 1.25);
  assert.equal(first.steps, 1);
  const second = consumeSteps(first.accumulator, FIXED_DT * 0.75);
  assert.equal(second.steps, 1);
  assert.ok(second.accumulator < 1e-10);
});
