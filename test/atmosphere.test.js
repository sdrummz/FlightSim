import assert from 'node:assert/strict';
import test from 'node:test';
import { atmosphere, SEA_LEVEL_DENSITY } from '../src/sim/atmosphere.js';

test('ISA density at sea level is 1.225', () => {
  const air = atmosphere(0);
  assert.ok(Math.abs(air.density - SEA_LEVEL_DENSITY) < 1e-12);
  assert.ok(Math.abs(air.densityRatio - 1) < 1e-12);
  assert.ok(Math.abs(air.temperature - 288.15) < 1e-9);
  assert.ok(Math.abs(air.pressure - 101325) < 1e-6);
});

test('ISA density ratio at 5000 ft is about 0.86', () => {
  const air = atmosphere(5000 * 0.3048);
  assert.ok(Math.abs(air.densityRatio - 0.86) < 0.015, `density ratio ${air.densityRatio}`);
  assert.ok(air.density < SEA_LEVEL_DENSITY);
  assert.ok(air.temperature < 288.15);
});
