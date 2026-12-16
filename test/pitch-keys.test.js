import assert from 'node:assert/strict';
import test from 'node:test';
import { airplanes } from '../src/aircraft/catalog.js';
import {
  commandElevator,
  createKeyboard,
  keyDown,
  keyUp,
  stepKeyboard,
} from '../src/input/keyboard.js';
import { FIXED_DT } from '../src/loop.js';
import { longitudinalForces } from '../src/sim/aero.js';
import { pitchOf } from '../src/sim/frames.js';
import { step } from '../src/sim/integrate.js';
import { trim } from '../src/sim/trim.js';

const DEG = Math.PI / 180;

function flyKey(aircraft, code, hold, fidelity, speed) {
  const gearDown = aircraft.gearFixed !== false;
  const trimmed = trim(
    aircraft,
    speed ?? aircraft.cruiseSpeed,
    speed == null ? aircraft.cruiseAltitude : 400,
    'clean',
    gearDown,
  );
  let state = trimmed.state;
  const keyboard = createKeyboard();
  keyboard.controls.elevatorTrim = trimmed.elevator;
  keyboard.controls.gearDown = gearDown;
  keyboard.controls.brakes = 0;
  keyDown(keyboard, code);
  const start = pitchOf(state.attitude);
  let maxAlpha = -Infinity;
  let minAlpha = Infinity;
  const inputsFor = () => {
    const controls = stepKeyboard(keyboard, FIXED_DT, aircraft);
    return {
      aircraft,
      elevator: commandElevator(controls),
      thrust: trimmed.thrust,
      flaps: 'clean',
      gearDown,
      fidelity,
      aileron: 0,
      rudder: 0,
    };
  };
  const sample = (inputs) => {
    const forces = longitudinalForces(state, aircraft, inputs);
    maxAlpha = Math.max(maxAlpha, forces.alpha);
    minAlpha = Math.min(minAlpha, forces.alpha);
    state = step(state, FIXED_DT, inputs);
  };
  for (let i = 0; i < Math.round(hold / FIXED_DT); i += 1) sample(inputsFor());
  keyUp(keyboard, code);
  for (let i = 0; i < Math.round(1 / FIXED_DT); i += 1) sample(inputsFor());
  return {
    pitch: pitchOf(state.attitude) - start,
    maxAlpha,
    minAlpha,
    stalled: maxAlpha >= aircraft.alphaStall,
    negativeStall: minAlpha <= -aircraft.alphaStall,
    crashed: Boolean(state.crashed),
  };
}

test('a half-second pitch key from cruise raises or lowers the nose without stalling', () => {
  for (const aircraft of airplanes) {
    for (const fidelity of ['normal', 'realistic', 'arcade']) {
      const up = flyKey(aircraft, 'KeyS', 0.5, fidelity);
      assert.equal(up.crashed, false, `${aircraft.id} ${fidelity}`);
      assert.equal(up.stalled, false, `${aircraft.id} ${fidelity} alpha ${up.maxAlpha}`);
      assert.ok(up.maxAlpha < aircraft.alphaStall * 0.75, `${aircraft.id} ${fidelity} alpha ${up.maxAlpha}`);
      assert.ok(up.pitch > 1.5 * DEG, `${aircraft.id} ${fidelity} pitch ${up.pitch}`);

      const down = flyKey(aircraft, 'KeyW', 0.5, fidelity);
      assert.equal(down.crashed, false, `${aircraft.id} ${fidelity}`);
      assert.equal(down.negativeStall, false, `${aircraft.id} ${fidelity} alpha ${down.minAlpha}`);
      assert.ok(down.pitch < -1.5 * DEG, `${aircraft.id} ${fidelity} pitch ${down.pitch}`);
    }
  }
});

test('holding S from just above stall speed still stalls the wing', () => {
  for (const aircraft of airplanes) {
    const result = flyKey(aircraft, 'KeyS', 4, 'normal', aircraft.stallSpeed * 1.3);
    assert.equal(result.crashed, false, aircraft.id);
    assert.equal(result.stalled, true, `${aircraft.id} alpha ${result.maxAlpha}`);
  }
});
