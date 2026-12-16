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
import { bankOf, headingOf, pitchOf } from '../src/sim/frames.js';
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
      pitchStick: controls.elevator,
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

function holdTrace(aircraft, code, seconds) {
  const gearDown = aircraft.gearFixed !== false;
  const trimmed = trim(
    aircraft,
    aircraft.cruiseSpeed,
    aircraft.cruiseAltitude,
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
  let early = start;
  let lateMin = Infinity;
  let lateMax = -Infinity;
  let reversals = 0;
  let lastSign = 0;
  const steps = Math.round(seconds / FIXED_DT);
  for (let i = 0; i < steps; i += 1) {
    const controls = stepKeyboard(keyboard, FIXED_DT, aircraft);
    const inputs = {
      aircraft,
      elevator: commandElevator(controls),
      pitchStick: controls.elevator,
      thrust: trimmed.thrust,
      flaps: 'clean',
      gearDown,
      fidelity: 'normal',
      aileron: 0,
      rudder: 0,
    };
    const forces = longitudinalForces(state, aircraft, inputs);
    maxAlpha = Math.max(maxAlpha, forces.alpha);
    minAlpha = Math.min(minAlpha, forces.alpha);
    const pitch = pitchOf(state.attitude);
    if (i * FIXED_DT > 3.5 && i * FIXED_DT < 4.5) early = pitch;
    if (i * FIXED_DT > 10) {
      lateMin = Math.min(lateMin, pitch);
      lateMax = Math.max(lateMax, pitch);
      const rate = state.omega.y;
      const sign = rate > 0.05 ? 1 : rate < -0.05 ? -1 : 0;
      if (sign && lastSign && sign !== lastSign) reversals += 1;
      if (sign) lastSign = sign;
    }
    state = step(state, FIXED_DT, inputs);
  }
  return {
    early: early - start,
    maxAlpha,
    minAlpha,
    lateSpan: lateMax - lateMin,
    reversals,
    crashed: Boolean(state.crashed),
  };
}

test('a held pitch key settles or pulls steadily instead of porpoising', () => {
  for (const aircraft of airplanes) {
    for (const code of ['KeyS', 'KeyW']) {
      const trace = holdTrace(aircraft, code, 36);
      const noseUp = code === 'KeyS';
      assert.equal(trace.crashed, false, `${aircraft.id} ${code}`);
      assert.ok(
        noseUp ? trace.early > 4 * DEG : trace.early < -4 * DEG,
        `${aircraft.id} ${code} early ${trace.early}`,
      );
      assert.ok(trace.reversals <= 4, `${aircraft.id} ${code} reversals ${trace.reversals}`);
      assert.ok(Math.abs(trace.maxAlpha) < 60 * DEG, `${aircraft.id} alpha ${trace.maxAlpha}`);
      assert.ok(Math.abs(trace.minAlpha) < 60 * DEG, `${aircraft.id} alpha ${trace.minAlpha}`);
    }
  }
});

test('a stall break does not slam the nose the other way', () => {
  for (const aircraft of airplanes) {
    const gearDown = aircraft.gearFixed !== false;
    const trimmed = trim(aircraft, aircraft.stallSpeed * 1.45, 600, 'clean', gearDown);
    let state = trimmed.state;
    const inputs = {
      aircraft,
      elevator: 1,
      thrust: trimmed.thrust,
      flaps: 'clean',
      gearDown,
      fidelity: 'normal',
    };
    let stalled = false;
    let minRate = Infinity;
    let maxRate = -Infinity;
    for (let i = 0; i < Math.round(6 / FIXED_DT); i += 1) {
      const forces = longitudinalForces(state, aircraft, inputs);
      if (forces.alpha >= aircraft.alphaStall) stalled = true;
      if (stalled) {
        minRate = Math.min(minRate, state.omega.y);
        maxRate = Math.max(maxRate, state.omega.y);
      }
      state = step(state, FIXED_DT, inputs);
      assert.equal(state.crashed, undefined, aircraft.id);
    }
    assert.equal(stalled, true, `${aircraft.id} never stalled`);
    const swing = maxRate - minRate;
    assert.ok(swing < 1.15, `${aircraft.id} stall swing ${swing}`);
  }
});

test('a hard cruise pull pitches through a maneuver without stalling', () => {
  for (const aircraft of airplanes) {
    const gearDown = aircraft.gearFixed !== false;
    const trimmed = trim(
      aircraft,
      aircraft.cruiseSpeed,
      aircraft.cruiseAltitude,
      'clean',
      gearDown,
    );
    let state = trimmed.state;
    const keyboard = createKeyboard();
    keyboard.controls.elevatorTrim = trimmed.elevator;
    keyboard.controls.gearDown = gearDown;
    keyboard.controls.brakes = 0;
    keyDown(keyboard, 'KeyS');
    const start = pitchOf(state.attitude);
    let maxPitch = start;
    let maxAlpha = -Infinity;
    let reversals = 0;
    let lastSign = 0;
    for (let i = 0; i < Math.round(8 / FIXED_DT); i += 1) {
      const controls = stepKeyboard(keyboard, FIXED_DT, aircraft);
      const inputs = {
        aircraft,
        elevator: commandElevator(controls),
        pitchStick: controls.elevator,
        thrust: trimmed.thrust,
        flaps: 'clean',
        gearDown,
        fidelity: 'normal',
        aileron: 0,
        rudder: 0,
      };
      const forces = longitudinalForces(state, aircraft, inputs);
      maxAlpha = Math.max(maxAlpha, forces.alpha);
      state = step(state, FIXED_DT, inputs);
      maxPitch = Math.max(maxPitch, pitchOf(state.attitude));
      const sign = state.omega.y > 0.08 ? 1 : state.omega.y < -0.08 ? -1 : 0;
      if (sign && lastSign && sign !== lastSign) reversals += 1;
      if (sign) lastSign = sign;
    }
    assert.equal(Boolean(state.crashed), false, aircraft.id);
    assert.ok(maxPitch - start > 35 * DEG, `${aircraft.id} pitch ${maxPitch - start}`);
    assert.ok(
      maxAlpha < aircraft.alphaStall + 12 * DEG,
      `${aircraft.id} alpha ${maxAlpha}`,
    );
    assert.ok(reversals <= 1, `${aircraft.id} reversals ${reversals}`);
  }
});

test('a steep turn from cruise does not stall the wing', () => {
  for (const aircraft of airplanes) {
    const gearDown = aircraft.gearFixed !== false;
    const trimmed = trim(
      aircraft,
      aircraft.cruiseSpeed,
      aircraft.cruiseAltitude,
      'clean',
      gearDown,
    );
    let state = trimmed.state;
    const startHeading = headingOf(state.attitude);
    let maxAlpha = -Infinity;
    const base = {
      aircraft,
      thrust: trimmed.thrust,
      flaps: 'clean',
      gearDown,
      fidelity: 'normal',
      rudder: 0,
    };
    for (let i = 0; i < Math.round(12 / FIXED_DT); i += 1) {
      const bank = bankOf(state.attitude);
      const target = 50 * DEG;
      const aileron = Math.max(-1, Math.min(1, 1.6 * (target - bank) - 0.35 * state.omega.x));
      const elevator = trimmed.elevator + 0.45;
      const inputs = { ...base, aileron, elevator, pitchStick: 0.45 };
      const forces = longitudinalForces(state, aircraft, inputs);
      maxAlpha = Math.max(maxAlpha, forces.alpha);
      state = step(state, FIXED_DT, inputs);
      assert.equal(state.crashed, undefined, aircraft.id);
    }
    const turn = Math.abs(headingOf(state.attitude) - startHeading);
    const wrapped = Math.min(turn, Math.abs(turn - 2 * Math.PI));
    assert.ok(maxAlpha < aircraft.alphaStall, `${aircraft.id} alpha ${maxAlpha}`);
    assert.ok(wrapped > 25 * DEG, `${aircraft.id} turn ${wrapped}`);
  }
});
