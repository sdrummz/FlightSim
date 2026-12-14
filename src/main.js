import { startLoop } from './loop.js';
import { trainer } from './aircraft/trainer.js';
import { longitudinalForces } from './sim/aero.js';
import { altitudeOf, bodyToNed, pitchOf } from './sim/frames.js';
import { step } from './sim/integrate.js';
import { trim } from './sim/trim.js';

const canvas = document.querySelector('#view');
const status = document.querySelector('#status');
const telemetry = document.querySelector('#telemetry');
const gl = canvas.getContext('webgl2', { alpha: false, antialias: false });

const sky = [0.494, 0.722, 0.91, 1];
const KNOT = 0.514444;
const FEET = 3.28084;
const FPM = 196.850394;

const keys = new Set();

function spawn() {
  const trimmed = trim(trainer, trainer.cruiseSpeed, trainer.cruiseAltitude);
  return {
    trimmed,
    state: trimmed.state,
    elevator: trimmed.elevator,
    thrust: trimmed.thrust,
  };
}

let flight = spawn();

function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const width = Math.max(1, Math.floor(canvas.clientWidth * dpr));
  const height = Math.max(1, Math.floor(canvas.clientHeight * dpr));
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
    gl.viewport(0, 0, width, height);
  }
}

function degrees(radians) {
  return radians * 180 / Math.PI;
}

function clamp(value, low, high) {
  return Math.max(low, Math.min(high, value));
}

function applyDebug(dt) {
  if (keys.has('KeyR')) {
    flight = spawn();
    return;
  }
  if (keys.has('KeyW')) flight.elevator = clamp(flight.elevator + 0.8 * dt, -1, 1);
  if (keys.has('KeyS')) flight.elevator = clamp(flight.elevator - 0.8 * dt, -1, 1);
  if (!keys.has('KeyW') && !keys.has('KeyS')) {
    const rest = flight.trimmed.elevator;
    const delta = rest - flight.elevator;
    const stepBack = 1.2 * dt;
    if (Math.abs(delta) <= stepBack) flight.elevator = rest;
    else flight.elevator += Math.sign(delta) * stepBack;
  }
  if (keys.has('ArrowUp')) flight.thrust = clamp(flight.thrust + 0.35 * dt, 0, 1);
  if (keys.has('ArrowDown')) flight.thrust = clamp(flight.thrust - 0.35 * dt, 0, 1);
  if (keys.has('KeyI')) flight.thrust = 0;
  if (keys.has('KeyT')) flight.thrust = flight.trimmed.thrust;
}

function showNumbers(steps) {
  const state = flight.state;
  const inputs = {
    aircraft: trainer,
    elevator: flight.elevator,
    thrust: flight.thrust,
    flaps: 'clean',
  };
  const forces = longitudinalForces(state, trainer, inputs);
  const speed = forces.airspeed;
  const altitude = altitudeOf(state.position);
  const vertical = -bodyToNed(state.attitude, state.velocity).z;
  telemetry.textContent = [
    `sim steps ${steps}`,
    `airspeed ${(speed / KNOT).toFixed(1)} kt`,
    `altitude ${(altitude * FEET).toFixed(0)} ft`,
    `vertical speed ${(vertical * FPM).toFixed(0)} ft/min`,
    `angle of attack ${degrees(forces.alpha).toFixed(2)} deg`,
    `pitch ${degrees(pitchOf(state.attitude)).toFixed(2)} deg`,
    `elevator ${flight.elevator.toFixed(3)}`,
    `thrust ${flight.thrust.toFixed(3)}  detent ${Math.round(flight.thrust * 10)}`,
    'debug  W/S elevator   Up/Down thrust   I idle   T trim thrust   R reset',
  ].join('\n');
  status.textContent = `sim steps ${steps}`;
}

window.addEventListener('keydown', (event) => {
  if (['ArrowUp', 'ArrowDown', 'KeyW', 'KeyS', 'KeyI', 'KeyT', 'KeyR'].includes(event.code)) {
    event.preventDefault();
  }
  keys.add(event.code);
});

window.addEventListener('keyup', (event) => {
  keys.delete(event.code);
});

if (!gl) {
  status.textContent = 'WebGL2 is not available in this browser.';
} else {
  window.addEventListener('resize', resize);
  resize();
  startLoop(
    (dt) => {
      applyDebug(dt);
      flight.state = step(flight.state, dt, {
        aircraft: trainer,
        elevator: flight.elevator,
        thrust: flight.thrust,
        flaps: 'clean',
      });
    },
    ({ steps }) => {
      resize();
      gl.clearColor(sky[0], sky[1], sky[2], sky[3]);
      gl.clear(gl.COLOR_BUFFER_BIT);
      showNumbers(steps);
    },
  );
}
