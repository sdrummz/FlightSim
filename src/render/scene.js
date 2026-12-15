import { lookAt, multiply, perspective } from '../math/mat4.js';
import { altitudeOf } from '../sim/frames.js';
import { cockpitTarget, createChase, updateChase } from './camera.js';
import { SUN_DIR } from './light.js';
import { buildAircraft, buildField, buildRunways, buildShadow, buildTerrain, buildTrees, buildWater, VERTEX_STRIDE } from './mesh.js';
import { createOrigin, nedDirectionToRender, nedToRender, rebaseOrigin } from './origin.js';
import { SCENE_FRAG, SCENE_VERT, SKY_FRAG, SKY_VERT } from './shade.js';

function compile(gl, type, source) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    throw new Error(gl.getShaderInfoLog(shader) || 'shader compile failed');
  }
  return shader;
}

function program(gl, vert, frag) {
  const result = gl.createProgram();
  gl.attachShader(result, compile(gl, gl.VERTEX_SHADER, vert));
  gl.attachShader(result, compile(gl, gl.FRAGMENT_SHADER, frag));
  gl.linkProgram(result);
  if (!gl.getProgramParameter(result, gl.LINK_STATUS)) {
    throw new Error(gl.getProgramInfoLog(result) || 'program link failed');
  }
  return result;
}

function upload(gl, vertices, indices = null) {
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.DYNAMIC_DRAW);
  const stride = VERTEX_STRIDE * 4;
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, stride, 0);
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(1, 3, gl.FLOAT, false, stride, 12);
  gl.enableVertexAttribArray(2);
  gl.vertexAttribPointer(2, 3, gl.FLOAT, false, stride, 24);
  gl.enableVertexAttribArray(3);
  gl.vertexAttribPointer(3, 2, gl.FLOAT, false, stride, 36);
  let indexBuffer = null;
  let count = vertices.length / VERTEX_STRIDE;
  if (indices) {
    indexBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indexBuffer);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);
    count = indices.length;
  }
  gl.bindVertexArray(null);
  return { vao, buffer, indexBuffer, count, indexed: Boolean(indices) };
}

function refresh(gl, mesh, vertices, indices = null) {
  gl.bindBuffer(gl.ARRAY_BUFFER, mesh.buffer);
  gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.DYNAMIC_DRAW);
  if (indices) {
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, mesh.indexBuffer);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);
    mesh.count = indices.length;
  } else {
    mesh.count = vertices.length / VERTEX_STRIDE;
  }
}

export function createScene(gl, worldSource) {
  const currentWorld = () => (typeof worldSource === 'function' ? worldSource() : worldSource);
  const sky = program(gl, SKY_VERT, SKY_FRAG);
  const scene = program(gl, SCENE_VERT, SCENE_FRAG);
  const skyVao = gl.createVertexArray();
  gl.bindVertexArray(skyVao);
  const skyBuffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, skyBuffer);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.bindVertexArray(null);

  const terrainMesh = upload(gl, new Float32Array(VERTEX_STRIDE), new Uint32Array([0, 0, 0]));
  const midMesh = upload(gl, new Float32Array(VERTEX_STRIDE), new Uint32Array([0, 0, 0]));
  const farMesh = upload(gl, new Float32Array(VERTEX_STRIDE), new Uint32Array([0, 0, 0]));
  const treeMesh = upload(gl, new Float32Array(VERTEX_STRIDE));
  const waterMesh = upload(gl, new Float32Array(VERTEX_STRIDE));
  const fieldMesh = upload(gl, new Float32Array(VERTEX_STRIDE));
  const runwayMesh = upload(gl, new Float32Array(VERTEX_STRIDE));
  const aircraftMesh = upload(gl, new Float32Array(VERTEX_STRIDE));
  const shadowMesh = upload(gl, new Float32Array(VERTEX_STRIDE));

  const chase = createChase();
  let origin = createOrigin();
  let nearCenter = null;
  let midCenter = null;
  let farCenter = null;
  let treeCenter = null;
  let waterCenter = null;
  let fieldOrigin = null;
  let initialized = false;
  let worldId = '';
  let clock = 0;

  function drawMesh(mesh, mode) {
    gl.uniform1i(gl.getUniformLocation(scene, 'uMode'), mode);
    gl.bindVertexArray(mesh.vao);
    if (mesh.indexed) gl.drawElements(gl.TRIANGLES, mesh.count, gl.UNSIGNED_INT, 0);
    else gl.drawArrays(gl.TRIANGLES, 0, mesh.count);
  }

  function draw(state, dt, steps, view = 'chase', options = {}) {
    const world = currentWorld();
    if (world.id !== worldId) {
      worldId = world.id;
      nearCenter = null;
      midCenter = null;
      farCenter = null;
      treeCenter = null;
      waterCenter = null;
      fieldOrigin = null;
      initialized = false;
    }
    if (!initialized) {
      origin = createOrigin(state.position);
      initialized = true;
    }
    const runwayWidth = world.airports[0].runways[0].width;
    const nextOrigin = rebaseOrigin(origin, state.position);
    const rebased = nextOrigin !== origin;
    origin = nextOrigin;
    updateChase(chase, state, dt, world);

    if (rebased) {
      nearCenter = null;
      midCenter = null;
      farCenter = null;
      treeCenter = null;
      waterCenter = null;
      fieldOrigin = null;
    }
    const drift = (center) => (center
      ? Math.hypot(state.position.x - center.x, state.position.y - center.y)
      : Infinity);
    if (drift(nearCenter) > 260) {
      const near = buildTerrain(world, state.position, origin, 1600, 24);
      refresh(gl, terrainMesh, near.vertices, near.indices);
      nearCenter = near.center;
    }
    if (drift(midCenter) > 900) {
      const mid = buildTerrain(world, state.position, origin, 5200, 64);
      refresh(gl, midMesh, mid.vertices, mid.indices);
      midCenter = mid.center;
    }
    if (drift(farCenter) > 2200) {
      const far = buildTerrain(world, state.position, origin, 18000, 170);
      refresh(gl, farMesh, far.vertices, far.indices);
      farCenter = far.center;
    }
    if (drift(treeCenter) > 640) {
      const trees = buildTrees(world, state.position, origin);
      refresh(gl, treeMesh, trees.vertices);
      treeCenter = { x: state.position.x, y: state.position.y };
    }
    if (drift(waterCenter) > 700) {
      const water = buildWater(world, state.position, origin, 5200, 90);
      refresh(gl, waterMesh, water.vertices);
      waterCenter = { x: state.position.x, y: state.position.y };
    }
    if (fieldOrigin !== origin) {
      refresh(gl, fieldMesh, buildField(world, origin).vertices);
      refresh(gl, runwayMesh, buildRunways(world, origin).vertices);
      fieldOrigin = origin;
    }

    const aircraft = buildAircraft(state, origin, steps, view, options);
    refresh(gl, aircraftMesh, aircraft.vertices);
    const shadow = buildShadow(state, world, origin);
    refresh(gl, shadowMesh, shadow.vertices);

    const pose = view === 'cockpit' ? cockpitTarget(state) : chase;
    const eye = nedToRender(pose.position, origin);
    const target = nedToRender(pose.look, origin);
    const up = nedDirectionToRender(pose.up);
    const viewMatrix = lookAt(eye, target, up);
    const aspect = gl.drawingBufferWidth / Math.max(1, gl.drawingBufferHeight);
    const fov = view === 'cockpit' ? 75 * Math.PI / 180 : 60 * Math.PI / 180;
    const near = view === 'cockpit' ? 0.12 : 0.4;
    const projection = perspective(fov, aspect, near, 32000);
    const viewProj = multiply(projection, viewMatrix);

    const forward = {
      x: target.x - eye.x,
      y: target.y - eye.y,
      z: target.z - eye.z,
    };
    const fl = Math.hypot(forward.x, forward.y, forward.z) || 1;
    forward.x /= fl;
    forward.y /= fl;
    forward.z /= fl;
    let right = {
      x: forward.y * up.z - forward.z * up.y,
      y: forward.z * up.x - forward.x * up.z,
      z: forward.x * up.y - forward.y * up.x,
    };
    const rl = Math.hypot(right.x, right.y, right.z) || 1;
    right = { x: right.x / rl, y: right.y / rl, z: right.z / rl };
    const camUp = {
      x: right.y * forward.z - right.z * forward.y,
      y: right.z * forward.x - right.x * forward.z,
      z: right.x * forward.y - right.y * forward.x,
    };

    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.disable(gl.CULL_FACE);
    gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    const altitude = altitudeOf(state.position);
    gl.useProgram(sky);
    gl.bindVertexArray(skyVao);
    gl.uniform3f(gl.getUniformLocation(sky, 'uForward'), forward.x, forward.y, forward.z);
    gl.uniform3f(gl.getUniformLocation(sky, 'uRight'), right.x, right.y, right.z);
    gl.uniform3f(gl.getUniformLocation(sky, 'uUp'), camUp.x, camUp.y, camUp.z);
    gl.uniform3f(gl.getUniformLocation(sky, 'uSun'), SUN_DIR.x, SUN_DIR.y, SUN_DIR.z);
    gl.uniform1f(gl.getUniformLocation(sky, 'uAspect'), aspect);
    gl.uniform1f(gl.getUniformLocation(sky, 'uTan'), Math.tan(fov / 2));
    gl.uniform1f(gl.getUniformLocation(sky, 'uAltitude'), altitude);
    gl.uniform1f(gl.getUniformLocation(sky, 'uTime'), clock);
    gl.depthMask(false);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.depthMask(true);

    gl.useProgram(scene);
    gl.uniformMatrix4fv(gl.getUniformLocation(scene, 'uViewProj'), false, viewProj);
    gl.uniform3f(gl.getUniformLocation(scene, 'uSun'), SUN_DIR.x, SUN_DIR.y, SUN_DIR.z);
    gl.uniform3f(gl.getUniformLocation(scene, 'uEye'), eye.x, eye.y, eye.z);
    gl.uniform2f(gl.getUniformLocation(scene, 'uOriginEN'), origin.y, origin.x);
    gl.uniform1f(gl.getUniformLocation(scene, 'uFogDensity'), 0.000072);
    gl.uniform1f(gl.getUniformLocation(scene, 'uAltitude'), altitude);
    gl.uniform1f(gl.getUniformLocation(scene, 'uHalfWidth'), runwayWidth / 2);
    gl.uniform1f(gl.getUniformLocation(scene, 'uTime'), clock);
    clock += Math.min(Math.max(dt, 0), 0.05);

    gl.enable(gl.POLYGON_OFFSET_FILL);
    gl.polygonOffset(2.5, 2.5);
    drawMesh(farMesh, 0);
    gl.polygonOffset(1.2, 1.2);
    drawMesh(midMesh, 0);
    gl.disable(gl.POLYGON_OFFSET_FILL);
    drawMesh(terrainMesh, 0);
    drawMesh(fieldMesh, 4);
    drawMesh(runwayMesh, 1);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    drawMesh(waterMesh, 2);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    drawMesh(treeMesh, 4);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    drawMesh(shadowMesh, 5);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    drawMesh(aircraftMesh, 3);
    gl.bindVertexArray(null);

    return {
      origin: { ...origin },
      camera: { ...pose.position },
      view,
      error: gl.getError(),
    };
  }

  return { draw };
}
