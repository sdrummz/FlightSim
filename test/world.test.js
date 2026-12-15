import assert from 'node:assert/strict';
import test from 'node:test';
import { jet } from '../src/aircraft/jet.js';
import { trainer } from '../src/aircraft/trainer.js';
import {
  canStart,
  createSession,
  defaultChoices,
  describeBriefing,
  observeFlight,
  returnHome,
  startFlight,
} from '../src/game/session.js';
import { builtInWorld } from '../src/world/terrain.js';
import {
  generateWorld,
  headingSpread,
  MAX_LEG_NM,
  MIN_LEG_NM,
  worldReport,
} from '../src/world/generate.js';
import { HISTORY_KEY, readHistory, rememberWorld } from '../src/world/history.js';

function memoryStorage(initial) {
  const map = new Map(initial ?? []);
  return {
    getItem(key) {
      return map.has(key) ? map.get(key) : null;
    },
    setItem(key, value) {
      map.set(key, String(value));
    },
  };
}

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

test('recent seeds keep the newest eight and the same seed still rebuilds', () => {
  const storage = memoryStorage();
  const worlds = [];
  for (let i = 0; i < 9; i += 1) {
    const world = generateWorld(`kept-${i}`);
    worlds.push(world);
    rememberWorld(storage, world);
  }
  let recent = readHistory(storage);
  assert.equal(recent.length, 8);
  assert.equal(recent[0].seed, 'kept-8');
  assert.equal(recent.at(-1).seed, 'kept-1');
  rememberWorld(storage, worlds[3]);
  recent = readHistory(storage);
  assert.equal(recent[0].seed, 'kept-3');
  assert.equal(recent.filter((item) => item.seed === 'kept-3').length, 1);
  assert.deepEqual(generateWorld(recent[0].seed).airports, worlds[3].airports);
  rememberWorld(storage, builtInWorld);
  assert.equal(readHistory(storage).some((item) => item.seed === 'built-in'), false);
  assert.deepEqual(readHistory(memoryStorage([[HISTORY_KEY, 'not-json']])), []);
});

test('a generated world starts a cross-country and the briefing names the seed', () => {
  const generated = generateWorld('cross-seed');
  const session = createSession(generated, {
    ...defaultChoices(generated),
    mode: 'cross',
  });
  assert.equal(canStart(session.choices, generated), true);
  startFlight(session);
  observeFlight(session, session.flight.state, trainer);
  const runway = generated.airports[0].runways[0];
  const heading = runway.heading * Math.PI / 180;
  const along = {
    x: session.flight.state.position.x - runway.threshold.x,
    y: session.flight.state.position.y - runway.threshold.y,
  };
  assert.ok(Math.abs(along.x * Math.cos(heading) + along.y * Math.sin(heading) - 40) < 1);
  assert.ok(session.navigation.distanceNm >= MIN_LEG_NM && session.navigation.distanceNm <= MAX_LEG_NM);
  returnHome(session);
  assert.equal(session.phase, 'home');
  assert.equal(session.choices.worldId, generated.id);
  startFlight(session);
  assert.equal(session.phase, 'flying');
  assert.equal(session.world.seed, 'cross-seed');

  const briefing = describeBriefing(session.choices, generated, trainer);
  assert.ok(briefing.lines.some((line) => line.includes('Seed cross-seed')));
  for (const airport of generated.airports) {
    assert.ok(briefing.lines.some((line) => line.includes(airport.name)));
  }

  const high = generated.airports.find((airport) => airport.elevation >= 600);
  const elsewhere = generated.airports.find((airport) => airport.id !== high.id);
  const warned = describeBriefing({
    mode: 'cross',
    fidelity: 'realistic',
    departureId: high.id,
    destinationId: elsewhere.id,
  }, generated, jet);
  assert.ok(warned.lines.some((line) => line.includes('high')));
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
