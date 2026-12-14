import { cycleFlaps } from '../sim/flaps.js';

// Keys are sampled on the simulation clock. The browser's own repeat is ignored.
// Attitude keys are held and spring back. Thrust, flaps, gear, trim, camera,
// brakes, and pause stay where they are set.
// S pulls the stick back and pitches the nose up. W pushes it forward.

export const SURFACE_RATE = 2.5;
export const SURFACE_RETURN = 4;
export const DETENT_REPEAT = 0.12;
export const TRIM_STEP = 0.05;

export function createKeyboard() {
  return {
    down: new Set(),
    pressed: new Set(),
    repeat: { ArrowUp: DETENT_REPEAT, ArrowDown: DETENT_REPEAT },
    resetCount: 0,
    controls: runwayControls(),
  };
}

export function runwayControls() {
  return {
    elevator: 0,
    aileron: 0,
    rudder: 0,
    elevatorTrim: 0,
    detent: 0,
    flaps: 'clean',
    gearDown: true,
    speedbrake: false,
    brakes: 1,
    camera: 'chase',
    paused: false,
  };
}

export function keyDown(keyboard, code) {
  if (keyboard.down.has(code)) return false;
  keyboard.down.add(code);
  keyboard.pressed.add(code);
  return true;
}

export function keyUp(keyboard, code) {
  keyboard.down.delete(code);
}

export function commandElevator(controls) {
  return clamp(controls.elevator + controls.elevatorTrim, -1, 1);
}

export function stepKeyboard(keyboard, dt, aircraft = {}) {
  const controls = keyboard.controls;
  const pauseEdge = takePress(keyboard, 'KeyP');
  const resetEdge = takePress(keyboard, 'KeyR');
  if (pauseEdge) controls.paused = !controls.paused;
  if (resetEdge) {
    const count = keyboard.resetCount + 1;
    Object.assign(controls, runwayControls());
    keyboard.resetCount = count;
    keyboard.repeat.ArrowUp = DETENT_REPEAT;
    keyboard.repeat.ArrowDown = DETENT_REPEAT;
    keyboard.pressed.clear();
    return controls;
  }
  if (controls.paused) {
    keyboard.pressed.clear();
    return controls;
  }

  const down = keyboard.down;
  controls.elevator = moveToward(controls.elevator, axisTarget(down.has('KeyW'), down.has('KeyS')), dt);
  controls.aileron = moveToward(controls.aileron, axisTarget(down.has('KeyA'), down.has('KeyD')), dt);
  controls.rudder = moveToward(controls.rudder, axisTarget(down.has('KeyQ'), down.has('KeyE')), dt);
  stepDetents(keyboard, dt);

  if (takePress(keyboard, 'KeyF')) controls.flaps = cycleFlaps(controls.flaps);
  if (takePress(keyboard, 'KeyG') && !aircraft.gearFixed) controls.gearDown = !controls.gearDown;
  if (takePress(keyboard, 'KeyV') && aircraft.speedbrake) controls.speedbrake = !controls.speedbrake;
  if (takePress(keyboard, 'BracketLeft')) {
    controls.elevatorTrim = clamp(controls.elevatorTrim + TRIM_STEP, -1, 1);
  }
  if (takePress(keyboard, 'BracketRight')) {
    controls.elevatorTrim = clamp(controls.elevatorTrim - TRIM_STEP, -1, 1);
  }
  if (takePress(keyboard, 'KeyC')) {
    controls.camera = controls.camera === 'cockpit' ? 'chase' : 'cockpit';
  }
  if (takePress(keyboard, 'KeyB')) controls.brakes = controls.brakes > 0 ? 0 : 1;
  keyboard.pressed.clear();
  return controls;
}

function stepDetents(keyboard, dt) {
  const upEdge = keyboard.pressed.has('ArrowUp');
  const downEdge = keyboard.pressed.has('ArrowDown');
  const upHeld = keyboard.down.has('ArrowUp');
  const downHeld = keyboard.down.has('ArrowDown');
  if ((upHeld || upEdge) && (downHeld || downEdge)) {
    keyboard.repeat.ArrowUp = DETENT_REPEAT;
    keyboard.repeat.ArrowDown = DETENT_REPEAT;
    keyboard.pressed.delete('ArrowUp');
    keyboard.pressed.delete('ArrowDown');
    return;
  }
  applyDetent(keyboard, 'ArrowUp', 1, dt, upHeld, upEdge);
  applyDetent(keyboard, 'ArrowDown', -1, dt, downHeld, downEdge);
}

function applyDetent(keyboard, code, direction, dt, held, edge) {
  if (edge) {
    keyboard.controls.detent = clampDetent(keyboard.controls.detent + direction);
    keyboard.repeat[code] = DETENT_REPEAT;
    keyboard.pressed.delete(code);
  }
  if (!held) {
    keyboard.repeat[code] = DETENT_REPEAT;
    return;
  }
  if (edge) return;
  keyboard.repeat[code] -= dt;
  while (keyboard.repeat[code] <= 0) {
    const next = clampDetent(keyboard.controls.detent + direction);
    keyboard.repeat[code] += DETENT_REPEAT;
    if (next === keyboard.controls.detent) break;
    keyboard.controls.detent = next;
  }
}

function axisTarget(negative, positive) {
  if (negative && positive) return null;
  if (positive) return 1;
  if (negative) return -1;
  return 0;
}

function moveToward(value, target, dt) {
  if (target == null) return value;
  const rate = target === 0 ? SURFACE_RETURN : SURFACE_RATE;
  const step = rate * Math.max(0, dt);
  const delta = target - value;
  if (Math.abs(delta) <= step) return target;
  return value + Math.sign(delta) * step;
}

function takePress(keyboard, code) {
  const hit = keyboard.pressed.has(code);
  if (hit) keyboard.pressed.delete(code);
  return hit;
}

function clamp(value, low, high) {
  return Math.max(low, Math.min(high, value));
}

function clampDetent(value) {
  return clamp(value, 0, 10);
}
