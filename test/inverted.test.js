import assert from 'node:assert/strict';
import test from 'node:test';
import { fromAxisAngle } from '../src/math/quat.js';
import { trainer } from '../src/aircraft/trainer.js';
import { airborneTrimmed } from '../src/game/spawn.js';
import { FIXED_DT } from '../src/loop.js';
import {
  bodyForceFromLiftDrag,
  liftCoefficient,
  longitudinalForces,
  pitchingCoefficient,
} from '../src/sim/aero.js';
import { FIDELITY } from '../src/sim/fidelity.js';
import { altitudeOf, bankOf, bodyToNed, headingOf, pitchOf } from '../src/sim/frames.js';
import { step } from '../src/sim/integrate.js';
import { trim } from '../src/sim/trim.js';
import { builtInWorld } from '../src/world/terrain.js';

const DEG = Math.PI / 180;

function wrap(angle) {
  let value = angle;
  while (value > Math.PI) value -= 2 * Math.PI;
  while (value < -Math.PI) value += 2 * Math.PI;
  return value;
}

test('negative angle of attack lifts toward the belly, and that is up when inverted', () => {
  const alpha = -8 * DEG;
  const cl = liftCoefficient(trainer, alpha, 0, 0, 'clean', FIDELITY.normal);
  assert.ok(cl < -0.3, `inverted cl ${cl}`);
  const body = bodyForceFromLiftDrag(cl, 0.05, alpha);
  assert.ok(body.z > 0, 'negative lift is toward the belly');
  const inverted = fromAxisAngle({ x: 1, y: 0, z: 0 }, Math.PI);
  const ned = bodyToNed(inverted, body);
  assert.ok(ned.z < 0, 'inverted, that force is toward the sky');
});

test('a held stick cannot pin a deep stall, and the negative stall restores the other way', () => {
  const stall = trainer.alphaStall;
  const before = pitchingCoefficient(trainer, stall - 2 * DEG, 1, 0, 'clean', FIDELITY.normal);
  assert.ok(before > 0, 'stick back still pitches the nose up before the stall');
  const deep = pitchingCoefficient(trainer, stall + 12 * DEG, 1, 0, 'clean', FIDELITY.normal);
  assert.ok(deep < 0, `held aft stick at a deep stall still raises the nose: ${deep}`);
  const negative = pitchingCoefficient(trainer, -(stall + 12 * DEG), -1, 0, 'clean', FIDELITY.normal);
  assert.ok(negative > 0, `negative stall does not unload: ${negative}`);
});

test('an upright stall breaks instead of locking the wing at a deep angle', () => {
  const trimmed = trim(trainer, 45, 400);
  let state = trimmed.state;
  const inputs = {
    aircraft: trainer,
    fidelity: 'normal',
    thrust: 0.15,
    elevator: 1,
    aileron: 0,
    rudder: 0,
    flaps: 'clean',
    gearDown: true,
  };
  let sawStall = false;
  let deep = 0;
  for (let i = 0; i < Math.round(8 / FIXED_DT); i += 1) {
    const forces = longitudinalForces(state, trainer, inputs);
    if (forces.alpha >= trainer.alphaStall) sawStall = true;
    if (forces.alpha > 35 * DEG) deep += 1;
    state = step(state, FIXED_DT, inputs);
    assert.ok(!state.crashed, state.crashReason);
  }
  assert.equal(sawStall, true);
  assert.ok(deep / 120 < 1, `deep stall lasted ${deep / 120} s`);
});

function splitS(fidelity) {
  const started = airborneTrimmed(trainer, builtInWorld);
  let state = started.state;
  state.fidelity = fidelity;
  const base = {
    aircraft: trainer,
    fidelity,
    thrust: started.trimmed.thrust,
    flaps: 'clean',
    gearDown: true,
    brakes: 0,
    rudder: 0,
  };
  let inputs = { ...base, elevator: started.trimmed.elevator, aileron: 1 };
  let rolled = false;
  for (let i = 0; i < Math.round(6 / FIXED_DT); i += 1) {
    state = step(state, FIXED_DT, inputs, builtInWorld);
    const bank = Math.abs(bankOf(state.attitude));
    if (Math.abs(bank - Math.PI) < 12 * DEG) {
      rolled = true;
      break;
    }
  }
  const startHeading = headingOf(state.attitude);
  const startAltitude = altitudeOf(state.position);
  inputs = { ...base, elevator: 1, aileron: 0 };
  let maxAlpha = 0;
  let minPitch = pitchOf(state.attitude);
  for (let i = 0; i < Math.round(10 / FIXED_DT); i += 1) {
    const forces = longitudinalForces(state, trainer, inputs, builtInWorld);
    maxAlpha = Math.max(maxAlpha, Math.abs(forces.alpha));
    state = step(state, FIXED_DT, inputs, builtInWorld);
    if (state.crashed) return { rolled, crashed: state.crashReason };
    minPitch = Math.min(minPitch, pitchOf(state.attitude));
    const bank = Math.abs(bankOf(state.attitude));
    const turn = Math.abs(wrap(headingOf(state.attitude) - startHeading));
    const drop = startAltitude - altitudeOf(state.position);
    const speed = Math.hypot(state.velocity.x, state.velocity.y, state.velocity.z);
    if (turn > 140 * DEG && bank < 30 * DEG && drop > 40 && speed > trainer.stallSpeed) {
      return {
        rolled,
        crashed: null,
        done: true,
        maxAlpha,
        minPitch,
        speed,
        turn,
        drop,
      };
    }
  }
  return { rolled, crashed: null, done: false, maxAlpha, minPitch };
}

test('a half-roll and a pull finishes a split-S without a deep stall', () => {
  for (const fidelity of ['normal', 'realistic', 'arcade']) {
    const result = splitS(fidelity);
    assert.equal(result.rolled, true, fidelity);
    assert.equal(result.crashed, null, fidelity);
    assert.equal(result.done, true, `${fidelity} ${JSON.stringify(result)}`);
    assert.ok(result.maxAlpha < 40 * DEG, `${fidelity} alpha ${result.maxAlpha}`);
    assert.ok(result.minPitch < -45 * DEG, `${fidelity} pitch ${result.minPitch}`);
  }
});
