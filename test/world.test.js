import assert from 'node:assert/strict';
import test from 'node:test';
import { builtInWorld } from '../src/world/terrain.js';
import {
  generateWorld,
  headingSpread,
  worldReport,
} from '../src/world/generate.js';

const SEEDS = [
  'a', 'b', 'c', '0', 'flight', 'zzzzzz', 'phase-10', ' ',
  'seed:1', '9'.repeat(40), 'harbor', 'built-in', '',
];

function heightSamples(world) {
  const samples = [];
  for (let x = -80000; x <= 80000; x += 20000) {
    for (let y = -80000; y <= 80000; y += 20000) {
      samples.push(world.height(x, y));
    }
  }
  for (const airport of world.airports) {
    const runway = airport.runways[0];
    const heading = runway.heading * Math.PI / 180;
    for (const distance of [0, runway.length / 2, runway.length]) {
      const x = runway.threshold.x + Math.cos(heading) * distance;
      const y = runway.threshold.y + Math.sin(heading) * distance;
      samples.push(world.height(x, y));
    }
  }
  return samples;
}

test('the same seed rebuilds the same airports and the same heights', () => {
  const first = generateWorld('kelan-reach');
  const second = generateWorld('kelan-reach');
  assert.deepEqual(second.airports, first.airports);
  assert.deepEqual(second.terrain, first.terrain);
  assert.equal(second.name, first.name);
  assert.equal(second.seed, 'kelan-reach');
  assert.deepEqual(heightSamples(second), heightSamples(first));
  assert.notDeepEqual(generateWorld('other-seed').airports, first.airports);
});

test('every generated world has the long runway, the short runway, the elevation split, and differing headings', () => {
  for (const seed of SEEDS) {
    const world = generateWorld(seed);
    const report = worldReport(world);
    assert.equal(world.airports.length, 4, seed);
    assert.ok(report.long, seed);
    assert.ok(report.short, seed);
    assert.ok(report.elevation, seed);
    assert.ok(report.headings, seed);
    assert.ok(report.separation, seed);
    assert.ok(report.inside, seed);
    assert.ok(headingSpread(world.airports.map((airport) => airport.runways[0].heading)) > 20);
  }
  for (let i = 0; i < 40; i += 1) {
    const report = worldReport(generateWorld(`batch-${i}`));
    assert.ok(report.long && report.short && report.elevation && report.headings);
    assert.ok(report.separation && report.inside);
  }
});

test('every generated runway is level from threshold to far end', () => {
  const world = generateWorld('level-pads');
  for (const airport of world.airports) {
    const runway = airport.runways[0];
    const heading = runway.heading * Math.PI / 180;
    for (const distance of [0, runway.length / 2, runway.length - 1]) {
      const x = runway.threshold.x + Math.cos(heading) * distance;
      const y = runway.threshold.y + Math.sin(heading) * distance;
      assert.equal(world.height(x, y), airport.elevation);
    }
    assert.equal(world.height(airport.position.x, airport.position.y), airport.elevation);
  }
});

test('generating a world leaves the built-in test world alone', () => {
  const before = builtInWorld.height(-760, 0);
  generateWorld('do-not-touch-harbor');
  assert.equal(builtInWorld.airports[0].name, 'Harbor Field');
  assert.equal(builtInWorld.airports[1].name, 'North Field');
  assert.equal(builtInWorld.height(-760, 0), before);
  assert.equal(before, builtInWorld.airports[0].elevation);
  assert.notEqual(builtInWorld.height(4000, 2500), builtInWorld.airports[0].elevation);
});
