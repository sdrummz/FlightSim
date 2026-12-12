import { startLoop } from './loop.js';

const canvas = document.querySelector('#view');
const status = document.querySelector('#status');
const gl = canvas.getContext('webgl2', { alpha: false, antialias: false });

const sky = [0.494, 0.722, 0.91, 1];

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

if (!gl) {
  status.textContent = 'WebGL2 is not available in this browser.';
} else {
  window.addEventListener('resize', resize);
  resize();
  startLoop(
    () => {},
    ({ steps }) => {
      resize();
      gl.clearColor(sky[0], sky[1], sky[2], sky[3]);
      gl.clear(gl.COLOR_BUFFER_BIT);
      status.textContent = `sim steps ${steps}`;
    },
  );
}
