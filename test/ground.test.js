import assert from 'node:assert/strict';
import test from 'node:test';
import { trainer } from '../src/aircraft/trainer.js';
import { approachState, parkedOnRunway } from '../src/game/spawn.js';
import { FIXED_DT } from '../src/loop.js';
import { groundEffectFactors, longitudinalForces } from '../src/sim/aero.js';
import { GRAVITY } from '../src/sim/eom.js';
import { altitudeOf, bankOf, bodyToNed, headingOf, pitchOf } from '../src/sim/frames.js';
import { gearForces } from '../src/sim/ground.js';
import { step } from '../src/sim/integrate.js';
import { builtInWorld } from '../src/world/terrain.js';

const world = builtInWorld;
const KNOT = 0.514444;

function fly(state, seconds, inputs) {
  const count = Math.round(seconds / FIXED_DT);
  let next = state;
  for (let i = 0; i < count; i += 1) next = step(next, FIXED_DT, inputs, world);
  return next;
}

test('the built-in runway is level and the terrain rises away from the pad', () => {
  const elevation = world.airports[0].elevation;
  assert.equal(world.height(-760, 0), elevation);
  assert.equal(world.height(0, 0), elevation);
  assert.equal(world.height(400, 12), elevation);
  assert.notEqual(world.height(4000, 2500), elevation);
  assert.equal(world.airports[0].runways.length, 1);
  assert.equal(world.airports[0].runways[0].heading, 0);
});

test('parked on the runway, the airplane settles and stays put, and normal force matches weight', () => {
  let state = parkedOnRunway(trainer, world);
  const start = { x: state.position.x, y: state.position.y };
  state = fly(state, 4, {
    aircraft: trainer,
    thrust: 0,
    brakes: 1,
    elevator: 0,
    flaps: 'clean',
    fidelity: 'normal',
  });
  const gear = gearForces(state, trainer, { brakes: 1 }, world);
  const weight = trainer.mass * GRAVITY;
  assert.ok(Math.abs(gear.normal - weight) / weight < 0.02, `normal ${gear.normal}, weight ${weight}`);
  assert.ok(Math.abs(state.gearNormal - weight) / weight < 0.02);
  assert.ok(state.weightOnWheels);
  assert.ok(Math.hypot(state.position.x - start.x, state.position.y - start.y) < 0.2);
  for (const wheel of gear.wheels) {
    assert.ok(wheel.compression >= 0.05 && wheel.compression <= 0.1, `${wheel.kind} compression ${wheel.compression}`);
  }
  assert.ok(Math.abs(pitchOf(state.attitude)) < 1 * Math.PI / 180);
  assert.ok(Math.abs(bankOf(state.attitude)) < 1 * Math.PI / 180);
});

test('releasing brakes with idle power does not roll the airplane through the terrain', () => {
  let state = parkedOnRunway(trainer, world);
  state = fly(state, 3, {
    aircraft: trainer,
    thrust: 0,
    brakes: 1,
    elevator: 0,
    flaps: 'clean',
    fidelity: 'normal',
  });
  const settled = altitudeOf(state.position);
  state = fly(state, 6, {
    aircraft: trainer,
    thrust: 0,
    brakes: 0,
    elevator: 0,
    flaps: 'clean',
    fidelity: 'normal',
  });
  const terrain = world.height(state.position.x, state.position.y);
  assert.equal(state.crashed, false);
  assert.ok(state.weightOnWheels);
  assert.ok(altitudeOf(state.position) > terrain + 0.8);
  assert.ok(Math.abs(altitudeOf(state.position) - settled) < 0.15);
  assert.ok(state.gearCompression < 0.2);
  assert.ok(Math.hypot(state.velocity.x, state.velocity.y) < 1);
});

test('full power, brakes released, rotation, and liftoff use a trainer-length ground roll', () => {
  let state = parkedOnRunway(trainer, world);
  const parked = {
    aircraft: trainer,
    thrust: 0,
    brakes: 1,
    elevator: 0,
    flaps: 'clean',
    fidelity: 'normal',
    aileron: 0,
    rudder: 0,
  };
  state = fly(state, 1.5, parked);
  const origin = { x: state.position.x, y: state.position.y };
  const restAlt = altitudeOf(state.position);
  let lifted = null;
  for (let i = 0; i < 120 * 40; i += 1) {
    const speed = Math.hypot(state.velocity.x, state.velocity.y, state.velocity.z);
    const pitch = pitchOf(state.attitude);
    let elevator = 0;
    if (speed > 26) elevator = pitch < 10 * Math.PI / 180 ? 0.55 : 0.18;
    state = step(state, FIXED_DT, { ...parked, thrust: 1, brakes: 0, elevator }, world);
    if (state.crashed) break;
    if (state.liftoff && !state.weightOnWheels && altitudeOf(state.position) > restAlt + 0.6) {
      lifted = state;
      break;
    }
  }
  assert.equal(state.crashed, false, state.crashReason);
  assert.ok(lifted, 'the trainer lifted off');
  const roll = Math.hypot(lifted.position.x - origin.x, lifted.position.y - origin.y);
  assert.ok(roll > 120 && roll < 700, `ground roll ${roll} m`);
  assert.ok(Math.abs(headingOf(lifted.attitude)) < 8 * Math.PI / 180);
});

function flyApproach() {
  const spawned = approachState(trainer, world, { descent: 3.05, speed: 32.1, height: 42, distance: 520 });
  let state = spawned.state;
  let elevator = spawned.trimmed.elevator;
  let thrust = spawned.trimmed.thrust;
  let aileron = 0;
  let rudder = 0;
  for (let i = 0; i < 120 * 40; i += 1) {
    const agl = altitudeOf(state.position) - world.height(state.position.x, state.position.y) - 1.2;
    const speed = Math.hypot(state.velocity.x, state.velocity.y, state.velocity.z);
    const pitch = pitchOf(state.attitude);
    const bank = bankOf(state.attitude);
    const heading = headingOf(state.attitude);
    const vs = -bodyToNed(state.attitude, state.velocity).z;
    const forces = longitudinalForces(state, trainer, { elevator, thrust, flaps: 'landing', fidelity: 'normal' }, world);
    const flare = agl < 8;
    const targetPitch = flare ? 7 * Math.PI / 180 : 2.2 * Math.PI / 180;
    const targetVs = flare ? -0.4 : -3.05;
    const desired = spawned.trimmed.elevator
      + 1.6 * (targetPitch - pitch)
      - 0.35 * state.omega.y
      + 0.04 * (targetVs - vs);
    elevator += Math.max(-1.4 * FIXED_DT, Math.min(1.4 * FIXED_DT, desired - elevator));
    elevator = Math.max(-0.4, Math.min(0.7, elevator));
    const targetSpeed = flare ? 28.5 : 32.1;
    thrust += Math.max(-0.4 * FIXED_DT, Math.min(0.4 * FIXED_DT, 0.08 * (targetSpeed - speed)));
    thrust = Math.max(0, Math.min(1, thrust));
    if (state.landingReport) thrust = 0;
    const desiredBank = Math.max(-8 * Math.PI / 180, Math.min(8 * Math.PI / 180, -0.04 * state.position.y - 0.8 * heading));
    aileron = Math.max(-0.4, Math.min(0.4, 1.4 * (desiredBank - bank) - 0.25 * state.omega.x));
    rudder = Math.max(-0.4, Math.min(0.4, -1.2 * heading - 0.2 * state.omega.z - 0.8 * forces.beta));
    state = step(state, FIXED_DT, {
      aircraft: trainer,
      elevator,
      thrust,
      aileron,
      rudder,
      flaps: 'landing',
      brakes: state.landingReport ? 0.6 : 0,
      fidelity: 'normal',
    }, world);
    if (state.crashed || state.landingReport) return state;
  }
  return state;
}

test('a stabilized approach flown from the numbers fills the landing report', () => {
  const state = flyApproach();
  assert.equal(state.crashed, false, state.crashReason);
  const report = state.landingReport;
  assert.ok(report, 'landing report filled in');
  assert.ok(Number.isFinite(report.centerlineOffset));
  assert.ok(Number.isFinite(report.headingError));
  assert.ok(Number.isFinite(report.descentRate));
  assert.ok(Number.isFinite(report.speedRatio));
  assert.equal(typeof report.nosewheelFirst, 'boolean');
  assert.ok(Number.isFinite(report.runwayRemaining));
  assert.ok(Math.abs(report.centerlineOffset) < 8, `offset ${report.centerlineOffset}`);
  assert.ok(Math.abs(report.headingError) < 8, `heading error ${report.headingError}`);
  assert.ok(report.descentRateFpm > 0 && report.descentRateFpm < 800, `descent ${report.descentRateFpm}`);
  assert.equal(report.nosewheelFirst, false);
  assert.ok(report.runwayRemaining > 400, `remaining ${report.runwayRemaining}`);
  assert.ok(report.speedRatio > 0.7 && report.speedRatio < 1.25, `speed ratio ${report.speedRatio}`);
});

test('a deliberate 2000 ft/min arrival is a crash', () => {
  const descent = 2000 / 196.850394;
  const spawned = approachState(trainer, world, { descent, speed: 32.1, height: 6, distance: 180 });
  let state = spawned.state;
  for (let i = 0; i < 120 * 4; i += 1) {
    const pitch = pitchOf(state.attitude);
    const elevator = spawned.trimmed.elevator + 1.8 * (spawned.trimmed.alpha - pitch) - 0.3 * state.omega.y;
    state = step(state, FIXED_DT, {
      aircraft: trainer,
      elevator,
      thrust: 0.35,
      flaps: 'landing',
      aileron: 0,
      rudder: 0,
      brakes: 0,
      fidelity: 'normal',
    }, world);
    if (state.crashed || state.landingReport) break;
  }
  assert.equal(state.crashed, true);
  assert.equal(state.crashReason, 'descent rate');
});

test('ground effect approaches free air above one wingspan and helps in the last few feet', () => {
  const far = groundEffectFactors(trainer.wingSpan, trainer.wingSpan);
  const near = groundEffectFactors(1.2, trainer.wingSpan);
  assert.ok(Math.abs(far.lift - 1) < 0.01, `far lift ${far.lift}`);
  assert.ok(Math.abs(far.induced - 1) < 0.03, `far induced ${far.induced}`);
  assert.ok(near.lift > 1.03, `near lift ${near.lift}`);
  assert.ok(near.induced < 0.9, `near induced ${near.induced}`);

  const high = approachState(trainer, world, { height: 80, distance: 200, descent: 0 }).state;
  const low = approachState(trainer, world, { height: 1.6, distance: 200, descent: 0 }).state;
  const inputs = { elevator: 0, thrust: 0.4, flaps: 'landing', fidelity: 'normal' };
  const highForce = longitudinalForces(high, trainer, inputs, world);
  const lowForce = longitudinalForces(low, trainer, inputs, world);
  const freeHigh = longitudinalForces(high, trainer, inputs, null);
  assert.ok(Math.abs(highForce.lift / freeHigh.lift - 1) < 0.01);
  assert.ok(lowForce.lift > highForce.lift * 1.02);
  assert.ok(lowForce.groundEffect.induced < highForce.groundEffect.induced);
});
