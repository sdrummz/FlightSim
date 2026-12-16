import assert from 'node:assert/strict';
import test from 'node:test';
import { fighter } from '../src/aircraft/fighter.js';
import { airplaneById, airplanes } from '../src/aircraft/catalog.js';
import { jet } from '../src/aircraft/jet.js';
import { afterburnerOpen } from '../src/audio/synth.js';
import { parkedOnRunway } from '../src/game/spawn.js';
import { FIXED_DT } from '../src/loop.js';
import { pilotEye } from '../src/render/camera.js';
import { waveDragIncrement } from '../src/sim/aero.js';
import { atmosphere, machNumber, speedOfSound } from '../src/sim/atmosphere.js';
import { longitudinalForces } from '../src/sim/aero.js';
import { GRAVITY } from '../src/sim/eom.js';
import { altitudeOf, bankOf, bodyToNed, headingOf, pitchOf } from '../src/sim/frames.js';
import { envelopeEvent } from '../src/sim/ground.js';
import { step } from '../src/sim/integrate.js';
import { engineThrust } from '../src/sim/propulsion.js';
import { trim } from '../src/sim/trim.js';
import { builtInWorld } from '../src/world/terrain.js';

const KNOT = 0.514444;

function airspeed(state) {
  return Math.hypot(state.velocity.x, state.velocity.y, state.velocity.z);
}

function fly(state, seconds, inputs, world = null) {
  const count = Math.round(seconds / FIXED_DT);
  let next = state;
  for (let i = 0; i < count; i += 1) next = step(next, FIXED_DT, inputs, world);
  return next;
}

function hold(trimmed) {
  return {
    aircraft: fighter,
    elevator: trimmed.elevator,
    thrust: trimmed.thrust,
    flaps: 'clean',
    gearDown: false,
    aileron: 0,
    rudder: 0,
    fidelity: 'normal',
  };
}

test('the fighter is a fourth airplane and the light jet thrust is unchanged', () => {
  assert.equal(airplaneById('fighter').id, 'fighter');
  assert.equal(airplanes.some((aircraft) => aircraft.id === 'fighter'), true);
  assert.equal(engineThrust(jet, 1, 80, 1.225, null), jet.maxThrust);
  assert.equal(waveDragIncrement(jet, 0.95), 0);
  assert.equal(afterburnerOpen(1, null), false);
  assert.equal(afterburnerOpen(0.8, fighter.military), false);
  assert.equal(afterburnerOpen(0.9, fighter.military), true);
});

test('military power is the dry rating and afterburner exceeds weight', () => {
  const dry = engineThrust(fighter, fighter.military, 0, 1.225, null);
  const burner = engineThrust(fighter, 1, 0, 1.225, null);
  const weight = fighter.mass * GRAVITY;
  assert.ok(Math.abs(dry - fighter.maxThrust * fighter.military) < 1);
  assert.ok(burner > dry * 1.2);
  assert.ok(dry / weight > 0.7, `dry ${dry / weight}`);
  assert.ok(burner / weight > 1, `burner ${burner / weight}`);
  const sea = atmosphere(0);
  assert.ok(Math.abs(speedOfSound(sea.temperature) - 340) < 2);
  assert.ok(machNumber(fighter.cruiseSpeed, atmosphere(fighter.cruiseAltitude).temperature) < fighter.machCrit);
  assert.ok(waveDragIncrement(fighter, 0.95) > waveDragIncrement(fighter, fighter.machCrit));
});

test('the fighter holds a 420 knot cruise and stalls near its targets', () => {
  const trimmed = trim(fighter, fighter.cruiseSpeed, fighter.cruiseAltitude, 'clean', false);
  assert.ok(Math.abs(trimmed.alpha) < 6 * Math.PI / 180);
  assert.ok(trimmed.thrust < fighter.military, `thrust ${trimmed.thrust}`);
  assert.ok(Math.abs(trimmed.moment) < 1e-6);
  const held = fly(trimmed.state, 15, hold(trimmed));
  const error = Math.abs(airspeed(held) - fighter.cruiseSpeed) / fighter.cruiseSpeed;
  assert.ok(error < 0.05, `speed error ${error}`);
  assert.ok(Math.abs(altitudeOf(held.position) - fighter.cruiseAltitude) < 8);
  assert.equal(held.crashed, undefined);

  function measured(flaps) {
    const altitude = 100;
    const gearDown = flaps !== 'clean';
    const target = flaps === 'landing' ? fighter.landingStallSpeed : fighter.stallSpeed;
    const start = trim(fighter, target * 1.45, altitude, flaps, gearDown);
    let state = start.state;
    let thrust = start.thrust;
    let elevator = start.elevator;
    let calm = 0;
    for (let i = 0; i < Math.round(80 / FIXED_DT); i += 1) {
      thrust = Math.max(0, thrust - 0.012 * FIXED_DT);
      const vs = -bodyToNed(state.attitude, state.velocity).z;
      const altitudeError = altitude - altitudeOf(state.position);
      const desired = start.elevator + 0.004 * altitudeError + 0.02 * (0 - vs) - 0.22 * state.omega.y;
      elevator += Math.max(-0.7 * FIXED_DT, Math.min(0.7 * FIXED_DT, desired - elevator));
      elevator = Math.max(-0.25, Math.min(0.55, elevator));
      const before = airspeed(state);
      const forces = longitudinalForces(state, fighter, {
        elevator, thrust, flaps, gearDown, fidelity: 'normal',
      });
      const crossed = forces.alpha >= fighter.alphaStall;
      state = step(state, FIXED_DT, {
        aircraft: fighter, elevator, thrust, flaps, gearDown, fidelity: 'normal',
      });
      if (Math.abs(vs) < 3.5 && Math.abs(altitudeError) < 25) calm += 1;
      else calm = Math.max(0, calm - 2);
      if (crossed && calm > 20) return before;
    }
    return null;
  }

  const clean = measured('clean') / KNOT;
  const landing = measured('landing') / KNOT;
  assert.ok(Math.abs(clean - 145) < 3, `clean ${clean}`);
  assert.ok(Math.abs(landing - 128) < 3, `landing ${landing}`);
  assert.ok(landing < clean);
});

test('stick back raises the nose, and a full roll is quicker than the light jet', () => {
  const trimmed = trim(fighter, fighter.stallSpeed * 1.6, 400, 'clean', false);
  const base = hold(trimmed);
  const pitched = fly(trimmed.state, 0.45, { ...base, elevator: trimmed.elevator + 0.35 });
  assert.ok(pitchOf(pitched.attitude) > trimmed.pitch);
  const rolled = fly(trimmed.state, 0.35, { ...base, aileron: 0.7 });
  const jetTrim = trim(jet, fighter.stallSpeed * 1.6, 400, 'clean', false);
  const jetRolled = fly(jetTrim.state, 0.35, {
    aircraft: jet,
    elevator: jetTrim.elevator,
    thrust: jetTrim.thrust,
    flaps: 'clean',
    gearDown: false,
    aileron: 0.7,
    rudder: 0,
    fidelity: 'normal',
  });
  assert.ok(rolled.omega.x > 0.05, `roll ${rolled.omega.x}`);
  assert.ok(rolled.omega.x > jetRolled.omega.x, `fighter ${rolled.omega.x} jet ${jetRolled.omega.x}`);
});

test('the fighter lifts off in a shorter run than the light jet', () => {
  function groundRoll(aircraft) {
    let state = parkedOnRunway(aircraft, builtInWorld);
    const base = {
      aircraft,
      thrust: 0,
      brakes: 1,
      elevator: 0,
      flaps: 'clean',
      gearDown: true,
      aileron: 0,
      rudder: 0,
      fidelity: 'normal',
    };
    state = fly(state, 1.2, base, builtInWorld);
    const origin = { x: state.position.x, y: state.position.y };
    const rest = altitudeOf(state.position);
    const rotate = aircraft.stallSpeed * 1.15;
    for (let i = 0; i < 120 * 50; i += 1) {
      const speed = airspeed(state);
      const pitch = pitchOf(state.attitude);
      const elevator = speed > rotate && pitch < 10 * Math.PI / 180 ? 0.55 : speed > rotate ? 0.1 : 0;
      state = step(state, FIXED_DT, { ...base, thrust: 1, brakes: 0, elevator }, builtInWorld);
      if (state.crashed) return { crashed: state.crashReason };
      if (state.liftoff && !state.weightOnWheels && altitudeOf(state.position) > rest + 0.8) {
        return { roll: Math.hypot(state.position.x - origin.x, state.position.y - origin.y) };
      }
    }
    return { timeout: true };
  }

  const fighterRoll = groundRoll(fighter);
  const jetRoll = groundRoll(jet);
  assert.ok(fighterRoll.roll > 80, JSON.stringify(fighterRoll));
  assert.ok(fighterRoll.roll < jetRoll.roll - 150, JSON.stringify({ fighterRoll, jetRoll }));
});

function wrap(angle) {
  let value = angle;
  while (value > Math.PI) value -= 2 * Math.PI;
  while (value < -Math.PI) value += 2 * Math.PI;
  return value;
}

test('a full aft stick finishes a loop and a split-S without the nose mushing out', () => {
  const trimmed = trim(fighter, 360 * KNOT, 2500, 'clean', false);
  let state = trimmed.state;
  const pull = {
    aircraft: fighter,
    fidelity: 'normal',
    thrust: 1,
    elevator: 1,
    aileron: 0,
    rudder: 0,
    flaps: 'clean',
    gearDown: false,
  };
  let maxAlpha = 0;
  let maxPitch = -Infinity;
  let minPitch = Infinity;
  let maxG = 0;
  let minSpeed = Infinity;
  let looped = false;
  for (let i = 0; i < Math.round(42 / FIXED_DT); i += 1) {
    const forces = longitudinalForces(state, fighter, pull);
    maxAlpha = Math.max(maxAlpha, Math.abs(forces.alpha));
    maxG = Math.max(maxG, state.loadFactor ?? 0);
    const speed = Math.hypot(state.velocity.x, state.velocity.y, state.velocity.z);
    minSpeed = Math.min(minSpeed, speed);
    const pitch = pitchOf(state.attitude);
    const bank = bankOf(state.attitude);
    maxPitch = Math.max(maxPitch, pitch);
    minPitch = Math.min(minPitch, pitch);
    state = step(state, FIXED_DT, pull);
    assert.equal(state.crashed, undefined);
    assert.ok(Number.isFinite(speed));
    if (
      i * FIXED_DT > 8
      && maxPitch > 75 * Math.PI / 180
      && minPitch < -60 * Math.PI / 180
      && Math.abs(pitch) < 20 * Math.PI / 180
      && Math.abs(bank) < 25 * Math.PI / 180
      && speed > fighter.stallSpeed
    ) {
      looped = true;
      break;
    }
  }
  assert.equal(looped, true);
  assert.ok(maxAlpha < 32 * Math.PI / 180, `loop alpha ${maxAlpha}`);
  assert.ok(maxG > 3, `loop load ${maxG}`);
  assert.ok(minSpeed > fighter.stallSpeed, `loop min speed ${minSpeed}`);

  const entry = trim(fighter, 300 * KNOT, 3200, 'clean', false);
  state = entry.state;
  const base = {
    aircraft: fighter,
    fidelity: 'normal',
    thrust: 0.85,
    flaps: 'clean',
    gearDown: false,
    rudder: 0,
  };
  let inputs = { ...base, elevator: entry.elevator, aileron: 1 };
  let rolled = false;
  let startHeading = 0;
  let startAltitude = 0;
  maxAlpha = 0;
  minPitch = pitchOf(state.attitude);
  let finished = false;
  for (let i = 0; i < Math.round(16 / FIXED_DT); i += 1) {
    const forces = longitudinalForces(state, fighter, inputs);
    maxAlpha = Math.max(maxAlpha, Math.abs(forces.alpha));
    minPitch = Math.min(minPitch, pitchOf(state.attitude));
    state = step(state, FIXED_DT, inputs);
    assert.equal(state.crashed, undefined);
    const speed = Math.hypot(state.velocity.x, state.velocity.y, state.velocity.z);
    if (!rolled && Math.abs(Math.abs(bankOf(state.attitude)) - Math.PI) < 12 * Math.PI / 180) {
      rolled = true;
      startHeading = headingOf(state.attitude);
      startAltitude = altitudeOf(state.position);
      inputs = { ...base, elevator: 1, aileron: 0 };
    }
    if (!rolled) continue;
    const turn = Math.abs(wrap(headingOf(state.attitude) - startHeading));
    const drop = startAltitude - altitudeOf(state.position);
    const bank = Math.abs(bankOf(state.attitude));
    const pitch = pitchOf(state.attitude);
    if (turn > 150 * Math.PI / 180 && bank < 25 * Math.PI / 180 && drop > 80 && speed > fighter.stallSpeed && Math.abs(pitch) < 25 * Math.PI / 180) {
      finished = true;
      break;
    }
  }
  assert.equal(rolled, true);
  assert.equal(finished, true);
  assert.ok(maxAlpha < 34 * Math.PI / 180, `split-S alpha ${maxAlpha}`);
  assert.ok(minPitch < -45 * Math.PI / 180, `split-S pitch ${minPitch}`);
});

test('realistic mode can overstress the fighter and normal mode does not', () => {
  assert.equal(envelopeEvent(8, 200, fighter, 'realistic'), null);
  assert.equal(envelopeEvent(9.2, 200, fighter, 'realistic'), 'overstress');
  assert.equal(envelopeEvent(9.2, 200, fighter, 'normal'), null);
  assert.equal(envelopeEvent(1, fighter.vne + 5, fighter, 'realistic'), 'overspeed');
  assert.equal(pilotEye(fighter).y, 0);
});
