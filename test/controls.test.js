import assert from 'node:assert/strict';
import test from 'node:test';
import { trainer } from '../src/aircraft/trainer.js';
import {
  DETENT_REPEAT,
  PITCH_RATE,
  SURFACE_RATE,
  SURFACE_RETURN,
  TRIM_STEP,
  commandElevator,
  createKeyboard,
  keyDown,
  keyUp,
  stepKeyboard,
} from '../src/input/keyboard.js';
import { FIXED_DT } from '../src/loop.js';

function hold(keyboard, code, seconds, aircraft = trainer) {
  keyDown(keyboard, code);
  const steps = Math.round(seconds / FIXED_DT);
  for (let i = 0; i < steps; i += 1) stepKeyboard(keyboard, FIXED_DT, aircraft);
}

function tap(keyboard, code, aircraft = trainer) {
  keyDown(keyboard, code);
  stepKeyboard(keyboard, FIXED_DT, aircraft);
  keyUp(keyboard, code);
  stepKeyboard(keyboard, FIXED_DT, aircraft);
}

test('ten taps of Up reach detent 10 and Down returns to 0', () => {
  const keyboard = createKeyboard();
  assert.equal(keyboard.controls.detent, 0);
  assert.equal(keyboard.controls.flaps, 'clean');
  for (let i = 0; i < 10; i += 1) tap(keyboard, 'ArrowUp');
  assert.equal(keyboard.controls.detent, 10);
  for (let i = 0; i < 10; i += 1) tap(keyboard, 'ArrowDown');
  assert.equal(keyboard.controls.detent, 0);
});

test('holding Up walks every detent and both arrows cancel', () => {
  const keyboard = createKeyboard();
  keyDown(keyboard, 'ArrowUp');
  stepKeyboard(keyboard, FIXED_DT, trainer);
  assert.equal(keyboard.controls.detent, 1);
  const repeats = 9;
  const steps = Math.round((DETENT_REPEAT * repeats) / FIXED_DT);
  for (let i = 0; i < steps; i += 1) stepKeyboard(keyboard, FIXED_DT, trainer);
  assert.equal(keyboard.controls.detent, 10);
  for (let i = 0; i < 30; i += 1) stepKeyboard(keyboard, FIXED_DT, trainer);
  assert.equal(keyboard.controls.detent, 10);

  const both = createKeyboard();
  keyDown(both, 'ArrowUp');
  keyDown(both, 'ArrowDown');
  for (let i = 0; i < 40; i += 1) stepKeyboard(both, FIXED_DT, trainer);
  assert.equal(both.controls.detent, 0);
});

test('flaps cycle clean, takeoff, landing, and back to clean', () => {
  const keyboard = createKeyboard();
  tap(keyboard, 'KeyF');
  assert.equal(keyboard.controls.flaps, 'takeoff');
  tap(keyboard, 'KeyF');
  assert.equal(keyboard.controls.flaps, 'landing');
  tap(keyboard, 'KeyF');
  assert.equal(keyboard.controls.flaps, 'clean');
  keyDown(keyboard, 'KeyF');
  keyDown(keyboard, 'KeyF');
  stepKeyboard(keyboard, FIXED_DT, trainer);
  assert.equal(keyboard.controls.flaps, 'takeoff');
  stepKeyboard(keyboard, FIXED_DT, trainer);
  assert.equal(keyboard.controls.flaps, 'takeoff');
});

test('S pulls the nose up, W pushes it down, and release springs back faster than it moves out', () => {
  const keyboard = createKeyboard();
  hold(keyboard, 'KeyS', 0.4);
  assert.ok(Math.abs(keyboard.controls.elevator - PITCH_RATE * 0.4) < 1e-9);
  assert.ok(keyboard.controls.elevator < 0.5);
  hold(keyboard, 'KeyS', 0.6);
  assert.ok(Math.abs(keyboard.controls.elevator - 1) < 1e-9);
  keyUp(keyboard, 'KeyS');
  const before = keyboard.controls.elevator;
  hold(keyboard, 'unused', 0);
  stepKeyboard(keyboard, 0.1, trainer);
  const returned = before - keyboard.controls.elevator;
  assert.ok(returned > PITCH_RATE * 0.1);
  assert.equal(SURFACE_RETURN, 4);
  for (let i = 0; i < Math.round(0.2 / FIXED_DT); i += 1) stepKeyboard(keyboard, FIXED_DT, trainer);
  assert.ok(Math.abs(keyboard.controls.elevator) < 1e-9);

  const push = createKeyboard();
  hold(push, 'KeyW', 0.2);
  assert.ok(Math.abs(push.controls.elevator - (-PITCH_RATE * 0.2)) < 1e-9);
  assert.ok(push.controls.elevator < -0.15);
  keyUp(push, 'KeyW');
  hold(push, 'unused', 0.3);
  assert.ok(Math.abs(push.controls.elevator) < 1e-6);
});

test('holding both pitch keys leaves the elevator where it is', () => {
  const keyboard = createKeyboard();
  hold(keyboard, 'KeyS', 0.2);
  const held = keyboard.controls.elevator;
  keyDown(keyboard, 'KeyW');
  for (let i = 0; i < 30; i += 1) stepKeyboard(keyboard, FIXED_DT, trainer);
  assert.equal(keyboard.controls.elevator, held);
});

test('aileron and rudder move with the keys and spring back', () => {
  const keyboard = createKeyboard();
  hold(keyboard, 'KeyD', 0.2);
  assert.ok(keyboard.controls.aileron > 0.4);
  keyUp(keyboard, 'KeyD');
  hold(keyboard, 'unused', 0.3);
  assert.ok(Math.abs(keyboard.controls.aileron) < 1e-6);

  hold(keyboard, 'KeyA', 0.2);
  assert.ok(keyboard.controls.aileron < -0.4);
  keyUp(keyboard, 'KeyA');

  const yaw = createKeyboard();
  hold(yaw, 'KeyE', 0.2);
  assert.ok(yaw.controls.rudder > 0.4);
  keyUp(yaw, 'KeyE');
  for (let i = 0; i < Math.round(0.3 / FIXED_DT); i += 1) stepKeyboard(yaw, FIXED_DT, trainer);
  assert.ok(Math.abs(yaw.controls.rudder) < 1e-6);
  hold(yaw, 'KeyQ', 0.2);
  assert.ok(yaw.controls.rudder < -0.4);
});

test('trim stays after the key is released and adds to the stick', () => {
  const keyboard = createKeyboard();
  tap(keyboard, 'BracketLeft');
  tap(keyboard, 'BracketLeft');
  assert.equal(keyboard.controls.elevatorTrim, TRIM_STEP * 2);
  for (let i = 0; i < 40; i += 1) stepKeyboard(keyboard, FIXED_DT, trainer);
  assert.equal(keyboard.controls.elevatorTrim, TRIM_STEP * 2);
  tap(keyboard, 'BracketRight');
  assert.equal(keyboard.controls.elevatorTrim, TRIM_STEP);
  keyboard.controls.elevator = 0.2;
  assert.ok(Math.abs(commandElevator(keyboard.controls) - (0.2 + TRIM_STEP)) < 1e-12);
});

test('C switches chase and cockpit, and G does nothing on the trainer', () => {
  const keyboard = createKeyboard();
  assert.equal(keyboard.controls.camera, 'chase');
  tap(keyboard, 'KeyC');
  assert.equal(keyboard.controls.camera, 'cockpit');
  tap(keyboard, 'KeyC');
  assert.equal(keyboard.controls.camera, 'chase');
  tap(keyboard, 'KeyG');
  assert.equal(keyboard.controls.gearDown, true);

  const retractable = createKeyboard();
  tap(retractable, 'KeyG', { gearFixed: false });
  assert.equal(retractable.controls.gearDown, false);
  tap(retractable, 'KeyG', { gearFixed: false });
  assert.equal(retractable.controls.gearDown, true);
});

test('pause freezes the stick and the thrust repeat, and R restarts the runway controls', () => {
  const keyboard = createKeyboard();
  tap(keyboard, 'KeyP');
  assert.equal(keyboard.controls.paused, true);
  keyDown(keyboard, 'KeyS');
  keyDown(keyboard, 'ArrowUp');
  for (let i = 0; i < 40; i += 1) stepKeyboard(keyboard, FIXED_DT, trainer);
  assert.equal(keyboard.controls.elevator, 0);
  assert.equal(keyboard.controls.detent, 0);
  tap(keyboard, 'KeyP');
  assert.equal(keyboard.controls.paused, false);

  keyboard.controls.detent = 6;
  keyboard.controls.flaps = 'landing';
  tap(keyboard, 'KeyR');
  assert.equal(keyboard.controls.detent, 0);
  assert.equal(keyboard.controls.flaps, 'clean');
  assert.equal(keyboard.controls.brakes, 1);
  assert.equal(keyboard.controls.paused, false);
  assert.equal(keyboard.resetCount, 1);
});

test('B toggles the brakes', () => {
  const keyboard = createKeyboard();
  assert.equal(keyboard.controls.brakes, 1);
  tap(keyboard, 'KeyB');
  assert.equal(keyboard.controls.brakes, 0);
  tap(keyboard, 'KeyB');
  assert.equal(keyboard.controls.brakes, 1);
});
