import { startLoop } from './loop.js';
import { trainer } from './aircraft/trainer.js';
import { parkedOnRunway } from './game/spawn.js';
import { longitudinalForces } from './sim/aero.js';
import { cycleFlaps } from './sim/flaps.js';
import { altitudeOf, bankOf, bodyToNed, headingOf, pitchOf } from './sim/frames.js';
import { step } from './sim/integrate.js';
import { createScene } from './render/scene.js';
import { builtInWorld } from './world/terrain.js';

const canvas = document.querySelector('#view');
const status = document.querySelector('#status');
const telemetry = document.querySelector('#telemetry');
const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, preserveDrawingBuffer: true });

const KNOT = 0.514444;
const FEET = 3.28084;
const FPM = 196.850394;
const world = builtInWorld;

const keys = new Set();
let flapLatch = false;
let brakeLatch = false;

function spawn() {
  return {
    state: parkedOnRunway(trainer, world),
    elevator: 0,
    thrust: 0,
    aileron: 0,
    rudder: 0,
    flaps: 'clean',
    brakes: 1,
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
  if (keys.has('KeyS')) flight.elevator = clamp(flight.elevator + 0.8 * dt, -1, 1);
  if (keys.has('KeyW')) flight.elevator = clamp(flight.elevator - 0.8 * dt, -1, 1);
  if (!keys.has('KeyW') && !keys.has('KeyS')) {
    flight.elevator = spring(flight.elevator, 0, dt, 1.2);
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
  if (keys.has('KeyT')) flight.thrust = 1;
  if (keys.has('KeyF') && !flapLatch) {
    flight.flaps = cycleFlaps(flight.flaps);
    flapLatch = true;
  }
  if (!keys.has('KeyF')) flapLatch = false;
  if (keys.has('KeyB') && !brakeLatch) {
    flight.brakes = flight.brakes > 0 ? 0 : 1;
    brakeLatch = true;
  }
  if (!keys.has('KeyB')) brakeLatch = false;
}

function reportLines(report) {
  if (!report) return ['landing report  —'];
  return [
    `landing offset ${report.centerlineOffset.toFixed(2)} m`,
    `landing heading error ${report.headingError.toFixed(2)} deg`,
    `landing descent ${report.descentRateFpm.toFixed(0)} ft/min`,
    `landing speed ratio ${report.speedRatio.toFixed(2)} of 1.3 Vs`,
    `landing nosewheel first ${report.nosewheelFirst ? 'yes' : 'no'}`,
    `landing runway remaining ${report.runwayRemaining.toFixed(0)} m`,
  ];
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
    brakes: flight.brakes,
    fidelity: 'normal',
  };
  const forces = longitudinalForces(state, trainer, inputs, world);
  const speed = forces.airspeed;
  const altitude = altitudeOf(state.position);
  const terrain = world.height(state.position.x, state.position.y);
  const vertical = -bodyToNed(state.attitude, state.velocity).z;
  const weight = trainer.mass * 9.80665;
  telemetry.textContent = [
    `sim steps ${steps}`,
    `airspeed ${(speed / KNOT).toFixed(1)} kt`,
    `altitude ${(altitude * FEET).toFixed(0)} ft`,
    `height above terrain ${((altitude - terrain) * FEET).toFixed(1)} ft`,
    `vertical speed ${(vertical * FPM).toFixed(0)} ft/min`,
    `angle of attack ${degrees(forces.alpha).toFixed(2)} deg`,
    `sideslip ${degrees(forces.beta).toFixed(2)} deg`,
    `pitch ${degrees(pitchOf(state.attitude)).toFixed(2)} deg`,
    `bank ${degrees(bankOf(state.attitude)).toFixed(2)} deg`,
    `heading ${degrees(headingOf(state.attitude)).toFixed(1)} deg`,
    `elevator ${flight.elevator.toFixed(3)}  aileron ${flight.aileron.toFixed(3)}  rudder ${flight.rudder.toFixed(3)}`,
    `flaps ${flight.flaps}  brakes ${flight.brakes > 0 ? 'set' : 'released'}`,
    `thrust ${flight.thrust.toFixed(3)}  detent ${Math.round(flight.thrust * 10)}`,
    `weight on wheels ${state.weightOnWheels ? 'yes' : 'no'}`,
    `gear normal ${(state.gearNormal ?? 0).toFixed(0)} N  weight ${weight.toFixed(0)} N`,
    `gear compression ${((state.gearCompression ?? 0) * 100).toFixed(1)} cm`,
    `position ${state.position.x.toFixed(1)} N  ${state.position.y.toFixed(1)} E`,
    `liftoff ${state.liftoff ? 'yes' : 'no'}`,
    `crash ${state.crashed ? state.crashReason : 'none'}`,
    ...reportLines(state.landingReport),
    'debug  S pull up   W push down   A/D roll   Q/E rudder   F flaps   B brakes   Up/Down thrust   I idle   T full thrust   R reset',
  ].join('\n');
  status.textContent = `sim steps ${steps}`;
}

window.addEventListener('keydown', (event) => {
  if ([
    'ArrowUp', 'ArrowDown', 'KeyW', 'KeyS', 'KeyA', 'KeyD', 'KeyQ', 'KeyE',
    'KeyF', 'KeyB', 'KeyI', 'KeyT', 'KeyR',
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
  let scene = null;
  try {
    scene = createScene(gl, world);
  } catch (error) {
    status.textContent = error.message;
  }
  let lastDraw = performance.now();
  if (scene) startLoop(
    (dt) => {
      applyDebug(dt);
      flight.state = step(flight.state, dt, {
        aircraft: trainer,
        elevator: flight.elevator,
        thrust: flight.thrust,
        aileron: flight.aileron,
        rudder: flight.rudder,
        flaps: flight.flaps,
        brakes: flight.brakes,
        fidelity: 'normal',
      }, world);
    },
    ({ steps }) => {
      resize();
      const now = performance.now();
      const dt = Math.min(0.1, Math.max(0, (now - lastDraw) / 1000));
      lastDraw = now;
      const drawn = scene.draw(flight.state, dt, steps);
      window.flightsimView = drawn;
      showNumbers(steps);
    },
  );
}
