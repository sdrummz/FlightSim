import { startLoop } from './loop.js';
import { fromAxisAngle, length } from './math/quat.js';
import { GRAVITY } from './sim/eom.js';
import { altitudeOf, headingOf, pitchOf } from './sim/frames.js';
import { step } from './sim/integrate.js';
import { createState } from './sim/state.js';

const canvas = document.querySelector('#view');
const status = document.querySelector('#status');
const telemetry = document.querySelector('#telemetry');
const gl = canvas.getContext('webgl2', { alpha: false, antialias: false });

const sky = [0.494, 0.722, 0.91, 1];
const START_ALTITUDE = 1000;
const START_PITCH = 20 * Math.PI / 180;
const RESET_AFTER = 4;

function freshBrick() {
  return createState({
    position: { x: 0, y: 0, z: -START_ALTITUDE },
    attitude: fromAxisAngle({ x: 0, y: 1, z: 0 }, START_PITCH),
    mass: 1100,
    inertia: { x: 800, y: 1200, z: 1600 },
  });
}

let brick = freshBrick();
let simTime = 0;
let startAltitude = START_ALTITUDE;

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

function showNumbers(steps) {
  const altitude = altitudeOf(brick.position);
  const lost = startAltitude - altitude;
  const expected = 0.5 * GRAVITY * simTime * simTime;
  telemetry.textContent = [
    `sim steps ${steps}`,
    `sim time ${simTime.toFixed(3)} s`,
    `altitude ${altitude.toFixed(3)} m`,
    `altitude lost ${lost.toFixed(3)} m`,
    `½ g t² ${expected.toFixed(3)} m`,
    `pitch ${degrees(pitchOf(brick.attitude)).toFixed(2)} deg`,
    `heading ${degrees(headingOf(brick.attitude)).toFixed(2)} deg`,
    `quaternion norm ${length(brick.attitude).toFixed(6)}`,
    `body velocity ${brick.velocity.x.toFixed(2)} ${brick.velocity.y.toFixed(2)} ${brick.velocity.z.toFixed(2)} m/s`,
  ].join('\n');
  status.textContent = `sim steps ${steps}`;
}

if (!gl) {
  status.textContent = 'WebGL2 is not available in this browser.';
} else {
  window.addEventListener('resize', resize);
  resize();
  startLoop(
    (dt) => {
      brick = step(brick, dt);
      simTime += dt;
      if (simTime >= RESET_AFTER) {
        brick = freshBrick();
        simTime = 0;
        startAltitude = START_ALTITUDE;
      }
    },
    ({ steps }) => {
      resize();
      gl.clearColor(sky[0], sky[1], sky[2], sky[3]);
      gl.clear(gl.COLOR_BUFFER_BIT);
      showNumbers(steps);
    },
  );
}
