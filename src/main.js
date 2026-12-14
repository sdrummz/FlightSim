import { startLoop } from './loop.js';
import { trainer } from './aircraft/trainer.js';
import { longitudinalForces } from './sim/aero.js';
import { cycleFlaps } from './sim/flaps.js';
import { altitudeOf, bankOf, bodyToNed, headingOf, pitchOf } from './sim/frames.js';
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
let flapLatch = false;

function spawn(flaps = 'clean') {
  const speed = flaps === 'landing' ? 34 : trainer.cruiseSpeed;
  const altitude = flaps === 'landing' ? 400 : trainer.cruiseAltitude;
  const trimmed = trim(trainer, speed, altitude, flaps);
  return {
    trimmed,
    state: trimmed.state,
    elevator: trimmed.elevator,
    thrust: trimmed.thrust,
    aileron: 0,
    rudder: 0,
    flaps,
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

function spring(value, rest, dt, rate) {
  const delta = rest - value;
  const stepBack = rate * dt;
  if (Math.abs(delta) <= stepBack) return rest;
  return value + Math.sign(delta) * stepBack;
}

function applyDebug(dt) {
  if (keys.has('KeyR')) {
    flight = spawn();
    return;
  }
  if (keys.has('KeyW')) flight.elevator = clamp(flight.elevator + 0.8 * dt, -1, 1);
  if (keys.has('KeyS')) flight.elevator = clamp(flight.elevator - 0.8 * dt, -1, 1);
  if (!keys.has('KeyW') && !keys.has('KeyS')) {
    flight.elevator = spring(flight.elevator, flight.trimmed.elevator, dt, 1.2);
  }
  if (keys.has('KeyD')) flight.aileron = clamp(flight.aileron + 0.9 * dt, -1, 1);
  if (keys.has('KeyA')) flight.aileron = clamp(flight.aileron - 0.9 * dt, -1, 1);
  if (!keys.has('KeyA') && !keys.has('KeyD')) flight.aileron = spring(flight.aileron, 0, dt, 1.4);
  if (keys.has('KeyE')) flight.rudder = clamp(flight.rudder + 0.9 * dt, -1, 1);
  if (keys.has('KeyQ')) flight.rudder = clamp(flight.rudder - 0.9 * dt, -1, 1);
  if (!keys.has('KeyQ') && !keys.has('KeyE')) flight.rudder = spring(flight.rudder, 0, dt, 1.4);
  if (keys.has('ArrowUp')) flight.thrust = clamp(flight.thrust + 0.35 * dt, 0, 1);
  if (keys.has('ArrowDown')) flight.thrust = clamp(flight.thrust - 0.35 * dt, 0, 1);
  if (keys.has('KeyI')) flight.thrust = 0;
  if (keys.has('KeyT')) flight.thrust = flight.trimmed.thrust;
  if (keys.has('KeyF') && !flapLatch) {
    flight.flaps = cycleFlaps(flight.flaps);
    flapLatch = true;
  }
  if (!keys.has('KeyF')) flapLatch = false;
}

function showNumbers(steps) {
  const state = flight.state;
  const inputs = {
    aircraft: trainer,
    elevator: flight.elevator,
    thrust: flight.thrust,
    aileron: flight.aileron,
    rudder: flight.rudder,
    flaps: flight.flaps,
    fidelity: 'normal',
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
    `sideslip ${degrees(forces.beta).toFixed(2)} deg`,
    `pitch ${degrees(pitchOf(state.attitude)).toFixed(2)} deg`,
    `bank ${degrees(bankOf(state.attitude)).toFixed(2)} deg`,
    `heading ${degrees(headingOf(state.attitude)).toFixed(1)} deg`,
    `elevator ${flight.elevator.toFixed(3)}  aileron ${flight.aileron.toFixed(3)}  rudder ${flight.rudder.toFixed(3)}`,
    `flaps ${flight.flaps}`,
    `thrust ${flight.thrust.toFixed(3)}  detent ${Math.round(flight.thrust * 10)}`,
    'debug  W/S elevator   A/D roll   Q/E rudder   F flaps   Up/Down thrust   I idle   T trim thrust   R reset',
  ].join('\n');
  status.textContent = `sim steps ${steps}`;
}

window.addEventListener('keydown', (event) => {
  if ([
    'ArrowUp', 'ArrowDown', 'KeyW', 'KeyS', 'KeyA', 'KeyD', 'KeyQ', 'KeyE',
    'KeyF', 'KeyI', 'KeyT', 'KeyR',
  ].includes(event.code)) {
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
        aileron: flight.aileron,
        rudder: flight.rudder,
        flaps: flight.flaps,
        fidelity: 'normal',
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
