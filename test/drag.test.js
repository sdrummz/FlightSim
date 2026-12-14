import assert from 'node:assert/strict';
import test from 'node:test';
import { complex } from '../src/aircraft/complex.js';
import { jet } from '../src/aircraft/jet.js';
import { trainer } from '../src/aircraft/trainer.js';
import { airborneTrimmed } from '../src/game/spawn.js';
import { createKeyboard, keyDown, keyUp, stepKeyboard } from '../src/input/keyboard.js';
import { FIXED_DT } from '../src/loop.js';
import { dragCoefficient, longitudinalForces } from '../src/sim/aero.js';
import { step } from '../src/sim/integrate.js';
import { panelReading } from '../src/ui/instruments.js';
import { builtInWorld } from '../src/world/terrain.js';

test('retractable gear and the jet speedbrake add drag', () => {
  for (const aircraft of [jet, complex]) {
    const down = dragCoefficient(aircraft, 0.4, 0.05, 'clean', true);
    const up = dragCoefficient(aircraft, 0.4, 0.05, 'clean', false);
    assert.ok(down > up + 0.01, aircraft.id);
  }
  const trainerDown = dragCoefficient(trainer, 0.4, 0.05, 'clean', true);
  const trainerUp = dragCoefficient(trainer, 0.4, 0.05, 'clean', false);
  assert.equal(trainerDown, trainerUp);

  const stowed = dragCoefficient(jet, 0.4, 0.05, 'clean', false, 1, false);
  const deployed = dragCoefficient(jet, 0.4, 0.05, 'clean', false, 1, true);
  assert.ok(deployed > stowed + 0.02);
  assert.equal(
    dragCoefficient(trainer, 0.4, 0.05, 'clean', true, 1, true),
    dragCoefficient(trainer, 0.4, 0.05, 'clean', true, 1, false),
  );
});

test('V toggles the jet speedbrake and the trainer ignores it', () => {
  const board = createKeyboard();
  keyDown(board, 'KeyV');
  stepKeyboard(board, FIXED_DT, jet);
  keyUp(board, 'KeyV');
  assert.equal(board.controls.speedbrake, true);
  keyDown(board, 'KeyV');
  stepKeyboard(board, FIXED_DT, jet);
  assert.equal(board.controls.speedbrake, false);

  const fixed = createKeyboard();
  keyDown(fixed, 'KeyV');
  stepKeyboard(fixed, FIXED_DT, trainer);
  assert.equal(fixed.controls.speedbrake, false);

  const state = airborneTrimmed(jet, builtInWorld).state;
  const open = { ...board.controls, speedbrake: true, detent: 4, gearDown: false };
  const reading = panelReading(
    state,
    open,
    longitudinalForces(state, jet, { speedbrake: true, gearDown: false, detent: 4 }, builtInWorld),
    jet,
  );
  assert.equal(reading.speedbrakeText, 'OUT');
});

test('the speedbrake slows the jet', () => {
  const started = airborneTrimmed(jet, builtInWorld);
  const base = {
    aircraft: jet,
    fidelity: 'normal',
    thrust: started.trimmed.thrust,
    elevator: started.trimmed.elevator,
    aileron: 0,
    rudder: 0,
    flaps: 'clean',
    gearDown: false,
    brakes: 0,
  };
  let clean = started.state;
  let dirty = structuredClone(started.state);
  for (let i = 0; i < Math.round(4 / FIXED_DT); i += 1) {
    clean = step(clean, FIXED_DT, { ...base, speedbrake: false }, builtInWorld);
    dirty = step(dirty, FIXED_DT, { ...base, speedbrake: true }, builtInWorld);
  }
  const cleanSpeed = Math.hypot(clean.velocity.x, clean.velocity.y, clean.velocity.z);
  const dirtySpeed = Math.hypot(dirty.velocity.x, dirty.velocity.y, dirty.velocity.z);
  assert.ok(dirtySpeed < cleanSpeed - 2, `boards ${dirtySpeed} clean ${cleanSpeed}`);
});
