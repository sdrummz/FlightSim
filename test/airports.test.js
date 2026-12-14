import assert from 'node:assert/strict';
import test from 'node:test';
import { trainer } from '../src/aircraft/trainer.js';
import { parkedOnRunway } from '../src/game/spawn.js';
import { FIXED_DT } from '../src/loop.js';
import { atmosphere, SEA_LEVEL_DENSITY } from '../src/sim/atmosphere.js';
import { altitudeOf, bankOf, headingOf, pitchOf } from '../src/sim/frames.js';
import { step } from '../src/sim/integrate.js';
import { headingSpread } from '../src/world/generate.js';
import { east, harbor, mesa, north } from '../src/world/airports.js';
import { builtInWorld } from '../src/world/terrain.js';

const world = builtInWorld;

function wrap(angle) {
  let value = angle;
  while (value > Math.PI) value -= 2 * Math.PI;
  while (value < -Math.PI) value += 2 * Math.PI;
  return value;
}

function clamp(value, low, high) {
  return Math.max(low, Math.min(high, value));
}

function takeoffRoll(airport, fidelity) {
  const runway = airport.runways[0];
  const heading = runway.heading * Math.PI / 180;
  let state = parkedOnRunway(trainer, world, { runway });
  state.fidelity = fidelity;
  const settle = {
    aircraft: trainer,
    thrust: 0,
    brakes: 1,
    elevator: 0,
    flaps: 'clean',
    fidelity,
    aileron: 0,
    rudder: 0,
    gearDown: true,
  };
  for (let i = 0; i < Math.round(1.5 / FIXED_DT); i += 1) {
    state = step(state, FIXED_DT, settle, world);
  }
  const origin = { x: state.position.x, y: state.position.y };
  const restAlt = altitudeOf(state.position);
  const sigma = atmosphere(airport.elevation).density / SEA_LEVEL_DENSITY;
  const rotateAt = 26 / Math.sqrt(sigma);
  for (let i = 0; i < Math.round(70 / FIXED_DT); i += 1) {
    const speed = Math.hypot(state.velocity.x, state.velocity.y, state.velocity.z);
    const error = wrap(headingOf(state.attitude) - heading);
    const pitch = pitchOf(state.attitude);
    let elevator = 0;
    if (speed > rotateAt) elevator = pitch < 12 * Math.PI / 180 ? 0.75 : 0.15;
    state = step(state, FIXED_DT, {
      ...settle,
      thrust: 1,
      brakes: 0,
      elevator,
      aileron: clamp(-bankOf(state.attitude) * 4, -1, 1),
      rudder: clamp(-error * 2.5, -1, 1),
    }, world);
    if (state.crashed) return { crashed: state.crashReason, distance: null };
    if (state.liftoff && !state.weightOnWheels && altitudeOf(state.position) > restAlt + 0.6) {
      return {
        crashed: null,
        distance: Math.hypot(state.position.x - origin.x, state.position.y - origin.y),
      };
    }
  }
  return { crashed: null, distance: null };
}

test('the built-in world has a short runway and a high runway with spread headings', () => {
  assert.deepEqual(world.airports.map((airport) => airport.id), ['harbor', 'north', 'east', 'mesa']);
  assert.ok(east.runways[0].length <= 3000 * 0.3048);
  assert.ok(mesa.elevation - harbor.elevation >= 2000 * 0.3048);
  assert.ok(headingSpread(world.airports.map((airport) => airport.runways[0].heading)) > 20);
  for (const airport of [harbor, north, east, mesa]) {
    const runway = airport.runways[0];
    const heading = runway.heading * Math.PI / 180;
    for (const distance of [0, runway.length / 2, runway.length - 1]) {
      const x = runway.threshold.x + Math.cos(heading) * distance;
      const y = runway.threshold.y + Math.sin(heading) * distance;
      assert.equal(world.height(x, y), airport.elevation, airport.name);
    }
  }
  assert.equal(world.height(0, 0), harbor.elevation);
  assert.notEqual(world.height(4000, 2500), harbor.elevation);
});

test('the high airport makes the realistic trainer takeoff roll clearly longer', () => {
  const sea = takeoffRoll(harbor, 'realistic');
  const high = takeoffRoll(mesa, 'realistic');
  assert.equal(sea.crashed, null);
  assert.equal(high.crashed, null);
  assert.ok(sea.distance > 120 && sea.distance < 700, `harbor roll ${sea.distance}`);
  assert.ok(high.distance > sea.distance * 1.25, `mesa ${high.distance} harbor ${sea.distance}`);
});
