// Standard gamepad, same actions as the keyboard.
// Left stick is roll and pitch. Bumpers are rudder.
// Triggers step the same 0–10 thrust lever. Positive pitch is stick back.

export const STICK_DEADZONE = 0.15;
export const TRIGGER_THRESHOLD = 0.55;

const HELD = [
  'thrustUp', 'thrustDown', 'pause', 'flaps', 'gear', 'brakes',
  'speedbrake', 'trimUp', 'trimDown', 'camera',
];

export function createGamepad() {
  return { held: Object.fromEntries(HELD.map((name) => [name, false])) };
}

export function stickAxis(value, deadzone = STICK_DEADZONE) {
  if (!Number.isFinite(value) || Math.abs(value) < deadzone) return 0;
  const sign = Math.sign(value);
  return sign * (Math.abs(value) - deadzone) / (1 - deadzone);
}

function buttonDown(buttons, index, analog = false) {
  const button = buttons?.[index];
  if (!button) return false;
  if (analog) return (button.value ?? 0) >= TRIGGER_THRESHOLD || Boolean(button.pressed);
  return Boolean(button.pressed) || (button.value ?? 0) >= 1;
}

function edge(gamepad, name, down) {
  const was = gamepad.held[name];
  gamepad.held[name] = Boolean(down);
  return Boolean(down) && !was;
}

export function readPad(gamepad, raw) {
  const buttons = raw?.buttons;
  const axes = raw?.axes ?? [];
  const thrustUp = buttonDown(buttons, 7, true);
  const thrustDown = buttonDown(buttons, 6, true);
  const left = buttonDown(buttons, 4);
  const right = buttonDown(buttons, 5);
  let rudder = 0;
  if (left && !right) rudder = -1;
  if (right && !left) rudder = 1;
  return {
    connected: Boolean(raw),
    elevator: stickAxis(axes[1] ?? 0),
    aileron: stickAxis(axes[0] ?? 0),
    rudder,
    thrustUp: { edge: edge(gamepad, 'thrustUp', thrustUp), held: thrustUp },
    thrustDown: { edge: edge(gamepad, 'thrustDown', thrustDown), held: thrustDown },
    flaps: edge(gamepad, 'flaps', buttonDown(buttons, 0)),
    gear: edge(gamepad, 'gear', buttonDown(buttons, 2)),
    brakes: edge(gamepad, 'brakes', buttonDown(buttons, 1)),
    speedbrake: edge(gamepad, 'speedbrake', buttonDown(buttons, 3)),
    trimUp: edge(gamepad, 'trimUp', buttonDown(buttons, 12)),
    trimDown: edge(gamepad, 'trimDown', buttonDown(buttons, 13)),
    camera: edge(gamepad, 'camera', buttonDown(buttons, 11)),
    pause: edge(gamepad, 'pause', buttonDown(buttons, 9)),
  };
}

export function pollGamepad(gamepad) {
  const pads = globalThis.navigator?.getGamepads?.() ?? [];
  let raw = null;
  for (const pad of pads) {
    if (pad?.connected) {
      raw = pad;
      break;
    }
  }
  return readPad(gamepad, raw);
}
