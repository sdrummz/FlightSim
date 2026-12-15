import assert from 'node:assert/strict';
import test from 'node:test';
import { backingScale, pictureOf, shouldPaint } from '../src/render/budget.js';

test('balanced keeps a normal screen and cuts a retina buffer under half', () => {
  const sharp = backingScale(2, pictureOf('sharp'));
  const balanced = backingScale(2, pictureOf('balanced'));
  const cool = backingScale(2, pictureOf('cool'));
  assert.equal(sharp, 2);
  assert.equal(balanced, 1.35);
  assert.equal(cool, 1);
  assert.ok((balanced * balanced) / (sharp * sharp) < 0.5);
  assert.equal(backingScale(1, pictureOf('balanced')), 1);
  assert.equal(backingScale(1, pictureOf('sharp')), 1);
  assert.equal(pictureOf('nope').id, 'balanced');
});

test('cool paints about thirty times a second and the others paint every frame', () => {
  const cool = pictureOf('cool');
  assert.equal(shouldPaint(0.01, cool), false);
  assert.equal(shouldPaint(0.02, cool), false);
  assert.equal(shouldPaint(1 / 30, cool), true);
  assert.equal(shouldPaint(0, pictureOf('balanced')), true);
  assert.equal(shouldPaint(0, pictureOf('sharp')), true);
});
