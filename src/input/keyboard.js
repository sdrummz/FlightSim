import { cycleFlaps } from '../sim/flaps.js';

// Keys are sampled on the simulation clock. The browser's own repeat is ignored.
// Attitude keys are held and spring back. Thrust, flaps, gear, trim, camera,
// brakes, and pause stay where they are set.
// S pulls the stick back and pitches the nose up. W pushes it forward.

export const SURFACE_RATE = 2.5;
export const SURFACE_RETURN = 4;
// Pitch travels slower than roll and yaw. Full elevator in under half a
// second put every airplane through the stall while the nose was still
// level, and the stall break then dropped it. One second to the stop
// makes a brief press a small pitch change. Release still uses the
// faster spring rate.
export const PITCH_RATE = 1;
export const DETENT_REPEAT = 0.12;
// A click of 0.05 pitched the trainer through several hundred feet a minute.
// 0.005 is small enough that one tap stays near level.
export const TRIM_STEP = 0.005;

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

function mixTarget(keyTarget, stick) {
  if (keyTarget == null) return null;
  if (!stick) return keyTarget;
  if (!keyTarget) return stick;
  return clamp(keyTarget + stick, -1, 1);
}

export function stepKeyboard(keyboard, dt, aircraft = {}, pad = null) {
  const controls = keyboard.controls;
  const pauseEdge = takePress(keyboard, 'KeyP') || Boolean(pad?.pause);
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
  controls.elevator = moveToward(
    controls.elevator,
    mixTarget(axisTarget(down.has('KeyW'), down.has('KeyS')), pad?.elevator ?? 0),
    dt,
    PITCH_RATE,
  );
  controls.aileron = moveToward(
    controls.aileron,
    mixTarget(axisTarget(down.has('KeyA'), down.has('KeyD')), pad?.aileron ?? 0),
    dt,
  );
  controls.rudder = moveToward(
    controls.rudder,
    mixTarget(axisTarget(down.has('KeyQ'), down.has('KeyE')), pad?.rudder ?? 0),
    dt,
  );
  stepDetents(keyboard, dt, {
    upEdge: keyboard.pressed.has('ArrowUp') || Boolean(pad?.thrustUp?.edge),
    downEdge: keyboard.pressed.has('ArrowDown') || Boolean(pad?.thrustDown?.edge),
    upHeld: down.has('ArrowUp') || Boolean(pad?.thrustUp?.held),
    downHeld: down.has('ArrowDown') || Boolean(pad?.thrustDown?.held),
  });

  if (takePress(keyboard, 'KeyF') || pad?.flaps) controls.flaps = cycleFlaps(controls.flaps);
  if ((takePress(keyboard, 'KeyG') || pad?.gear) && !aircraft.gearFixed) {
    controls.gearDown = !controls.gearDown;
  }
  if ((takePress(keyboard, 'KeyV') || pad?.speedbrake) && aircraft.speedbrake) {
    controls.speedbrake = !controls.speedbrake;
  }
  if (takePress(keyboard, 'BracketLeft') || pad?.trimUp) {
    controls.elevatorTrim = clamp(controls.elevatorTrim + TRIM_STEP, -1, 1);
  }
  if (takePress(keyboard, 'BracketRight') || pad?.trimDown) {
    controls.elevatorTrim = clamp(controls.elevatorTrim - TRIM_STEP, -1, 1);
  }
  if (takePress(keyboard, 'KeyC') || pad?.camera) {
    controls.camera = controls.camera === 'cockpit' ? 'chase' : 'cockpit';
  }
  if (takePress(keyboard, 'KeyB') || pad?.brakes) controls.brakes = controls.brakes > 0 ? 0 : 1;
  keyboard.pressed.clear();
  return controls;
}

function stepDetents(keyboard, dt, sources = null) {
  const upEdge = sources ? sources.upEdge : keyboard.pressed.has('ArrowUp');
  const downEdge = sources ? sources.downEdge : keyboard.pressed.has('ArrowDown');
  const upHeld = sources ? sources.upHeld : keyboard.down.has('ArrowUp');
  const downHeld = sources ? sources.downHeld : keyboard.down.has('ArrowDown');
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

function moveToward(value, target, dt, rate = SURFACE_RATE) {
  if (target == null) return value;
  const speed = target === 0 ? SURFACE_RETURN : rate;
  const step = speed * Math.max(0, dt);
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
