import assert from 'node:assert/strict';
import test from 'node:test';
import { jet } from '../src/aircraft/jet.js';
import { trainer } from '../src/aircraft/trainer.js';
import { createGamepad, readPad, stickAxis } from '../src/input/gamepad.js';
import {
  DETENT_REPEAT,
  PITCH_RATE,
  SURFACE_RATE,
  createKeyboard,
  keyDown,
  stepKeyboard,
} from '../src/input/keyboard.js';
import { FIXED_DT } from '../src/loop.js';

function raw(axes = [0, 0], buttons = {}) {
  const list = Array.from({ length: 16 }, () => ({ pressed: false, value: 0 }));
  for (const [index, value] of Object.entries(buttons)) {
    const amount = value === true ? 1 : value;
    list[index] = { pressed: amount >= 1, value: amount };
  }
  return { axes, buttons: list, connected: true };
}

function frames(gamepad, keyboard, seconds, sample, aircraft = trainer) {
  const count = Math.round(seconds / FIXED_DT);
  for (let i = 0; i < count; i += 1) {
    stepKeyboard(keyboard, FIXED_DT, aircraft, readPad(gamepad, sample));
  }
}

test('the stick deadzone is quiet and full deflection flies the same axes', () => {
  assert.equal(stickAxis(0.1), 0);
  assert.ok(stickAxis(1) > 0.99);
  assert.ok(stickAxis(-1) < -0.99);

  const gamepad = createGamepad();
  const keyboard = createKeyboard();
  frames(gamepad, keyboard, 0.5, raw([1, 1]));
  assert.ok(keyboard.controls.aileron > 0.9);
  const traveled = SURFACE_RATE * 0.5;
  assert.ok(keyboard.controls.aileron <= traveled + 0.02);
  assert.ok(Math.abs(keyboard.controls.elevator - PITCH_RATE * 0.5) < 0.02);
  assert.ok(keyboard.controls.elevator < 0.7);
  frames(gamepad, keyboard, 0.5, raw([1, 1]));
  assert.ok(keyboard.controls.elevator > 0.9);

  const centered = createKeyboard();
  frames(createGamepad(), centered, 0.5, raw([0.05, -0.05]));
  assert.equal(centered.controls.aileron, 0);
  assert.equal(centered.controls.elevator, 0);
});

test('bumpers yaw and the face buttons match the keyboard', () => {
  const gamepad = createGamepad();
  const keyboard = createKeyboard();
  frames(gamepad, keyboard, 0.4, raw([0, 0], { 5: true }));
  assert.ok(keyboard.controls.rudder > 0.8);

  const flaps = createKeyboard();
  const pad = createGamepad();
  stepKeyboard(flaps, FIXED_DT, trainer, readPad(pad, raw([0, 0], { 0: true })));
  assert.equal(flaps.controls.flaps, 'takeoff');
  stepKeyboard(flaps, FIXED_DT, trainer, readPad(pad, raw([0, 0], { 0: true })));
  assert.equal(flaps.controls.flaps, 'takeoff');
  stepKeyboard(flaps, FIXED_DT, trainer, readPad(pad, raw()));
  stepKeyboard(flaps, FIXED_DT, trainer, readPad(pad, raw([0, 0], { 0: true })));
  assert.equal(flaps.controls.flaps, 'landing');

  const gear = createKeyboard();
  const gears = createGamepad();
  stepKeyboard(gear, FIXED_DT, jet, readPad(gears, raw([0, 0], { 2: true })));
  assert.equal(gear.controls.gearDown, false);
  const fixed = createKeyboard();
  stepKeyboard(fixed, FIXED_DT, trainer, readPad(createGamepad(), raw([0, 0], { 2: true })));
  assert.equal(fixed.controls.gearDown, true);
});

test('triggers step the same 0 through 10 thrust lever as the arrow keys', () => {
  const gamepad = createGamepad();
  const keyboard = createKeyboard();
  for (let i = 0; i < 10; i += 1) {
    stepKeyboard(keyboard, FIXED_DT, trainer, readPad(gamepad, raw([0, 0], { 7: 1 })));
    stepKeyboard(keyboard, FIXED_DT, trainer, readPad(gamepad, raw()));
  }
  assert.equal(keyboard.controls.detent, 10);
  for (let i = 0; i < 10; i += 1) {
    stepKeyboard(keyboard, FIXED_DT, trainer, readPad(gamepad, raw([0, 0], { 6: 1 })));
    stepKeyboard(keyboard, FIXED_DT, trainer, readPad(gamepad, raw()));
  }
  assert.equal(keyboard.controls.detent, 0);

  const held = createKeyboard();
  const holdPad = createGamepad();
  const sample = raw([0, 0], { 7: 1 });
  stepKeyboard(held, FIXED_DT, trainer, readPad(holdPad, sample));
  assert.equal(held.controls.detent, 1);
  const steps = Math.round((DETENT_REPEAT * 9) / FIXED_DT);
  for (let i = 0; i < steps; i += 1) {
    stepKeyboard(held, FIXED_DT, trainer, readPad(holdPad, sample));
  }
  assert.equal(held.controls.detent, 10);

  const both = createKeyboard();
  keyDown(both, 'ArrowDown');
  const mixed = createGamepad();
  for (let i = 0; i < 40; i += 1) {
    stepKeyboard(both, FIXED_DT, trainer, readPad(mixed, raw([0, 0], { 7: 1 })));
  }
  assert.equal(both.controls.detent, 0);
});
