import { createStallHorn } from './audio/stall.js';
import { trainer } from './aircraft/trainer.js';
import { parkedOnRunway } from './game/spawn.js';
import { commandElevator, createKeyboard, keyDown, keyUp, stepKeyboard } from './input/keyboard.js';
import { startLoop } from './loop.js';
import { createScene } from './render/scene.js';
import { longitudinalForces } from './sim/aero.js';
import { step } from './sim/integrate.js';
import { drawPanel, panelReading } from './ui/instruments.js';
import { builtInWorld } from './world/terrain.js';

const canvas = document.querySelector('#view');
const panel = document.querySelector('#panel');
const status = document.querySelector('#status');
const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, preserveDrawingBuffer: true });
const panelCtx = panel.getContext('2d');

const world = builtInWorld;
const keyboard = createKeyboard();
const horn = createStallHorn();
const flightKeys = [
  'ArrowUp', 'ArrowDown', 'KeyW', 'KeyS', 'KeyA', 'KeyD', 'KeyQ', 'KeyE',
  'KeyF', 'KeyG', 'KeyB', 'KeyC', 'KeyP', 'KeyR', 'BracketLeft', 'BracketRight',
];

let flight = { state: parkedOnRunway(trainer, world) };
let seenReset = 0;

function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const width = Math.max(1, Math.floor(canvas.clientWidth * dpr));
  const height = Math.max(1, Math.floor(canvas.clientHeight * dpr));
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
    gl.viewport(0, 0, width, height);
  }
  const panelWidth = Math.max(1, Math.floor(panel.clientWidth * dpr));
  const panelHeight = Math.max(1, Math.floor(panel.clientHeight * dpr));
  if (panel.width !== panelWidth || panel.height !== panelHeight) {
    panel.width = panelWidth;
    panel.height = panelHeight;
  }
  panelCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

function inputs() {
  const controls = keyboard.controls;
  return {
    aircraft: trainer,
    elevator: commandElevator(controls),
    detent: controls.detent,
    aileron: controls.aileron,
    rudder: controls.rudder,
    flaps: controls.flaps,
    brakes: controls.brakes,
    gearDown: controls.gearDown,
    fidelity: 'normal',
  };
}

function showStatus(reading) {
  if (reading.paused) status.textContent = 'PAUSED';
  else if (reading.crashed) status.textContent = reading.crashReason;
  else status.textContent = '';
}

window.addEventListener('keydown', (event) => {
  if (event.repeat) return;
  if (flightKeys.includes(event.code)) event.preventDefault();
  if (keyDown(keyboard, event.code)) horn.resume();
});

window.addEventListener('keyup', (event) => {
  keyUp(keyboard, event.code);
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
  if (scene) {
    startLoop(
      (dt) => {
        stepKeyboard(keyboard, dt, trainer);
        if (keyboard.resetCount !== seenReset) {
          seenReset = keyboard.resetCount;
          flight = { state: parkedOnRunway(trainer, world) };
          return;
        }
        if (keyboard.controls.paused || dt === 0) return;
        flight.state = step(flight.state, dt, inputs(), world);
      },
      ({ steps }) => {
        resize();
        const controls = keyboard.controls;
        const forces = longitudinalForces(flight.state, trainer, inputs(), world);
        const reading = panelReading(flight.state, controls, forces, trainer);
        const drawn = scene.draw(flight.state, 1 / 60, steps, controls.camera);
        drawPanel(panelCtx, reading, panel.clientWidth, panel.clientHeight);
        horn.update(reading.stalled, reading.paused);
        showStatus(reading);
        window.flightsim = { reading, controls, drawn, steps };
      },
      () => keyboard.controls.paused,
    );
  }
}
