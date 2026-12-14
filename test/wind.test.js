import assert from 'node:assert/strict';
import test from 'node:test';
import { fromAxisAngle } from '../src/math/quat.js';
import { trainer } from '../src/aircraft/trainer.js';
import { airborneTrimmed, parkedOnRunway } from '../src/game/spawn.js';
import { describeBriefing, startFlight, createSession, defaultChoices } from '../src/game/session.js';
import { FIXED_DT } from '../src/loop.js';
import { airflow } from '../src/sim/aero.js';
import { deriv } from '../src/sim/eom.js';
import { bankOf, headingOf, nedToBody } from '../src/sim/frames.js';
import { step } from '../src/sim/integrate.js';
import { formatWind, panelWind, windNed, withWind } from '../src/sim/wind.js';
import { panelReading } from '../src/ui/instruments.js';
import { longitudinalForces } from '../src/sim/aero.js';
import { harbor } from '../src/world/airports.js';
import { builtInWorld } from '../src/world/terrain.js';

const world = builtInWorld;

test('wind from the east is a westbound air mass, and the panel shows it', () => {
  const ned = windNed({ fromDeg: 90, speed: 10 });
  assert.ok(Math.abs(ned.x) < 1e-9);
  assert.ok(ned.y < -4);
  assert.equal(ned.z, 0);
  assert.equal(formatWind({ fromDeg: 90, speed: 12 }), 'Wind from 090° at 12 kt');
  assert.equal(formatWind({ fromDeg: 0, speed: 0 }), 'Wind calm, 0 kt');
  assert.equal(panelWind({ fromDeg: 90, speed: 12 }), '090/12');
  assert.equal(panelWind({ speed: 0 }), 'CALM');

  const choices = {
    ...defaultChoices(world),
    windFrom: 90,
    windKt: 12,
  };
  const briefing = describeBriefing(choices, world, trainer);
  assert.ok(briefing.lines.some((line) => line.includes('Wind from 090° at 12 kt')));
  const session = createSession(world, choices);
  startFlight(session);
  assert.equal(session.wind.fromDeg, 90);
  assert.equal(session.wind.speed, 12);
  const state = session.flight.state;
  const reading = panelReading(
    state,
    session.flight.controls,
    longitudinalForces(state, trainer, {}, withWind(world, session.wind)),
    trainer,
    null,
    session.wind,
  );
  assert.equal(reading.windText, '090/12');
});

test('a normal-mode crosswind is a slip on runway heading and a crab takes it out', () => {
  const started = airborneTrimmed(trainer, world, { runway: harbor.runways[0] });
  const state = started.state;
  state.fidelity = 'normal';
  const windy = withWind(world, { fromDeg: 90, speed: 15 });
  const slipped = airflow(state, windy);
  const calm = airflow(state, world);
  assert.ok(Math.abs(slipped.beta) > Math.abs(calm.beta) + 0.12);

  const speed = Math.hypot(state.velocity.x, state.velocity.y, state.velocity.z);
  const cross = -windNed({ fromDeg: 90, speed: 15 }).y;
  const gamma = Math.atan2(cross, speed);
  const attitude = fromAxisAngle({ x: 0, y: 0, z: 1 }, gamma);
  const ground = { x: speed, y: 0, z: state.velocity.z };
  const crabbed = {
    ...state,
    attitude,
    velocity: nedToBody(attitude, ground),
  };
  const crab = airflow(crabbed, windy);
  assert.ok(Math.abs(crab.beta) < Math.abs(slipped.beta) * 0.35);

  const controls = {
    aircraft: trainer,
    fidelity: 'normal',
    thrust: started.trimmed.thrust,
    elevator: started.trimmed.elevator,
    flaps: 'clean',
    gearDown: true,
    brakes: 0,
  };
  const hold = (current) => {
    let error = headingOf(current.attitude);
    while (error > Math.PI) error -= 2 * Math.PI;
    while (error < -Math.PI) error += 2 * Math.PI;
    return {
      ...controls,
      aileron: Math.max(-1, Math.min(1, -bankOf(current.attitude) * 4)),
      rudder: Math.max(-1, Math.min(1, -error * 3)),
    };
  };
  let calmState = state;
  let windState = structuredClone(state);
  for (let i = 0; i < Math.round(4 / FIXED_DT); i += 1) {
    calmState = step(calmState, FIXED_DT, hold(calmState), world);
    windState = step(windState, FIXED_DT, hold(windState), windy);
  }
  assert.ok(Math.abs(headingOf(windState.attitude)) < 0.05);
  assert.ok(windState.position.y < calmState.position.y - 6);
});

test('realistic mode weathervanes into a crosswind on the ground', () => {
  let state = parkedOnRunway(trainer, world);
  const settle = {
    aircraft: trainer,
    thrust: 0,
    brakes: 1,
    elevator: 0,
    aileron: 0,
    rudder: 0,
    flaps: 'clean',
    gearDown: true,
  };
  for (let i = 0; i < Math.round(1.5 / FIXED_DT); i += 1) {
    state = step(state, FIXED_DT, { ...settle, fidelity: 'normal' }, world);
  }
  const windy = withWind(world, { fromDeg: 90, speed: 15 });
  const normal = deriv(state, { ...settle, fidelity: 'normal' }, windy);
  const realistic = deriv({ ...state, fidelity: 'realistic' }, { ...settle, fidelity: 'realistic' }, windy);
  assert.ok(realistic.moment.z > normal.moment.z + 200);
  assert.ok(realistic.moment.z > 0);

  let plain = state;
  let turned = structuredClone(state);
  for (let i = 0; i < Math.round(2 / FIXED_DT); i += 1) {
    plain = step(plain, FIXED_DT, { ...settle, fidelity: 'normal' }, windy);
    turned = step(turned, FIXED_DT, { ...settle, fidelity: 'realistic' }, windy);
  }
  assert.ok(headingOf(turned.attitude) > headingOf(plain.attitude) + 0.05);
  assert.ok(Math.hypot(turned.position.x - state.position.x, turned.position.y - state.position.y) < 2);
});
