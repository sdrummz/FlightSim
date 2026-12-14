import { lookAt, multiply, perspective } from '../math/mat4.js';
import { altitudeOf } from '../sim/frames.js';
import { cockpitTarget, createChase, updateChase } from './camera.js';
import { buildAircraft, buildRunways, buildShadow, buildTerrain, buildTrees, VERTEX_STRIDE } from './mesh.js';
import { createOrigin, nedDirectionToRender, nedToRender, rebaseOrigin } from './origin.js';

const SKY_VERT = `#version 300 es
layout(location = 0) in vec2 aPos;
out vec2 vNdc;
void main() {
  vNdc = aPos;
  gl_Position = vec4(aPos, 0.999, 1.0);
}`;

const SKY_FRAG = `#version 300 es
precision highp float;
in vec2 vNdc;
uniform vec3 uForward;
uniform vec3 uRight;
uniform vec3 uUp;
uniform float uAspect;
uniform float uTan;
uniform float uAltitude;
out vec4 fragColor;
float puff(vec2 p, vec2 c, float r) {
  return smoothstep(r, r * 0.42, length(p - c));
}
void main() {
  vec3 dir = normalize(uForward + uRight * vNdc.x * uAspect * uTan + uUp * vNdc.y * uTan);
  vec3 horizon = vec3(0.78, 0.84, 0.90);
  vec3 zenith = vec3(0.15, 0.36, 0.78);
  vec3 color = mix(horizon, zenith, pow(clamp(dir.y, 0.0, 1.0), 0.55));
  color = mix(color, vec3(0.08, 0.20, 0.48), clamp(uAltitude / 9000.0, 0.0, 1.0) * 0.5);
  vec3 sunDir = normalize(vec3(0.35, 0.82, 0.28));
  float facing = max(dot(dir, sunDir), 0.0);
  color += vec3(1.0, 0.95, 0.75) * pow(facing, 220.0);
  color += vec3(1.0, 0.78, 0.42) * pow(facing, 6.0) * 0.28;
  if (dir.y > 0.02) {
    vec2 p = dir.xz / (dir.y + 0.22);
    float clouds = puff(p, vec2(1.7, 0.35), 0.9);
    clouds += puff(p, vec2(-1.2, 1.15), 1.1);
    clouds += puff(p, vec2(0.15, -1.45), 0.75);
    clouds += puff(p, vec2(2.6, -0.55), 0.62);
    clouds *= smoothstep(0.02, 0.18, dir.y);
    color = mix(color, vec3(0.97, 0.98, 0.99), clamp(clouds, 0.0, 0.82));
  }
  if (dir.y < 0.0) color = mix(horizon, vec3(0.34, 0.44, 0.40), clamp(-dir.y * 1.5, 0.0, 1.0));
  fragColor = vec4(color, 1.0);
}`;

const SCENE_VERT = `#version 300 es
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec3 aColor;
layout(location = 3) in vec2 aUv;
uniform mat4 uViewProj;
out vec3 vNormal;
out vec3 vColor;
out vec3 vPos;
out vec2 vUv;
void main() {
  vNormal = aNormal;
  vColor = aColor;
  vPos = aPos;
  vUv = aUv;
  gl_Position = uViewProj * vec4(aPos, 1.0);
}`;

const SCENE_FRAG = `#version 300 es
precision highp float;
in vec3 vNormal;
in vec3 vColor;
in vec3 vPos;
in vec2 vUv;
uniform vec3 uSun;
uniform vec3 uEye;
uniform vec3 uFog;
uniform float uFogDensity;
uniform int uMode;
uniform float uHalfWidth;
out vec4 fragColor;
void main() {
  vec3 color = vColor;
  if (uMode == 1) {
    vec3 asphalt = vec3(0.17, 0.17, 0.18);
    float edge = step(uHalfWidth - 0.4, abs(vUv.x));
    float dash = step(0.52, fract(vUv.y / 14.0));
    float center = step(abs(vUv.x), 0.18) * dash;
    float marks = max(edge, center);
    color = mix(asphalt, vec3(0.93, 0.93, 0.90), marks);
  }
  vec3 n = normalize(vNormal);
  float hemi = clamp(n.y * 0.5 + 0.5, 0.0, 1.0);
  vec3 ambient = mix(vec3(0.30, 0.28, 0.24), vec3(0.56, 0.63, 0.72), hemi);
  float sun = max(dot(n, normalize(uSun)), 0.0);
  vec3 lit = color * (ambient + sun * vec3(0.82, 0.78, 0.68));
  if (uMode == 3) {
    vec3 viewDir = normalize(uEye - vPos);
    vec3 halfVec = normalize(normalize(uSun) + viewDir);
    float spec = pow(max(dot(n, halfVec), 0.0), 42.0);
    lit += spec * vec3(0.62, 0.60, 0.54);
  }
  float dist = length(vPos - uEye);
  float fog = 1.0 - exp(-dist * uFogDensity);
  fragColor = vec4(mix(lit, uFog, clamp(fog, 0.0, 1.0)), 1.0);
}`;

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

  const empty = upload(gl, new Float32Array(VERTEX_STRIDE));
  const terrainMesh = upload(gl, new Float32Array(VERTEX_STRIDE), new Uint32Array([0, 0, 0]));
  const farMesh = upload(gl, new Float32Array(VERTEX_STRIDE), new Uint32Array([0, 0, 0]));
  const treeMesh = upload(gl, new Float32Array(VERTEX_STRIDE));
  const runwayMesh = upload(gl, new Float32Array(VERTEX_STRIDE));
  const aircraftMesh = upload(gl, new Float32Array(VERTEX_STRIDE));
  const shadowMesh = upload(gl, new Float32Array(VERTEX_STRIDE));
  void empty;

  const chase = createChase();
  let origin = createOrigin();
  let terrainInfo = null;
  let initialized = false;
  let worldId = '';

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
      terrainInfo = null;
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

    const moved = !terrainInfo
      || Math.hypot(state.position.x - terrainInfo.center.x, state.position.y - terrainInfo.center.y) > 280
      || rebased
      || terrainInfo.origin.x !== origin.x
      || terrainInfo.origin.y !== origin.y
      || terrainInfo.origin.z !== origin.z;
    if (moved) {
      terrainInfo = buildTerrain(world, state.position, origin, 2200, 40);
      refresh(gl, terrainMesh, terrainInfo.vertices, terrainInfo.indices);
      const far = buildTerrain(world, state.position, origin, 14000, 200);
      refresh(gl, farMesh, far.vertices, far.indices);
      const trees = buildTrees(world, state.position, origin);
      refresh(gl, treeMesh, trees.vertices);
      const runwayBuilt = buildRunways(world, origin);
      refresh(gl, runwayMesh, runwayBuilt.vertices);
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
    const projection = perspective(fov, aspect, near, 22000);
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

    gl.useProgram(sky);
    gl.bindVertexArray(skyVao);
    gl.uniform3f(gl.getUniformLocation(sky, 'uForward'), forward.x, forward.y, forward.z);
    gl.uniform3f(gl.getUniformLocation(sky, 'uRight'), right.x, right.y, right.z);
    gl.uniform3f(gl.getUniformLocation(sky, 'uUp'), camUp.x, camUp.y, camUp.z);
    gl.uniform1f(gl.getUniformLocation(sky, 'uAspect'), aspect);
    gl.uniform1f(gl.getUniformLocation(sky, 'uTan'), Math.tan(fov / 2));
    gl.uniform1f(gl.getUniformLocation(sky, 'uAltitude'), altitudeOf(state.position));
    gl.depthMask(false);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.depthMask(true);

    gl.useProgram(scene);
    gl.uniformMatrix4fv(gl.getUniformLocation(scene, 'uViewProj'), false, viewProj);
    gl.uniform3f(gl.getUniformLocation(scene, 'uSun'), 0.35, 0.82, 0.28);
    gl.uniform3f(gl.getUniformLocation(scene, 'uEye'), eye.x, eye.y, eye.z);
    gl.uniform3f(gl.getUniformLocation(scene, 'uFog'), 0.74, 0.82, 0.90);
    gl.uniform1f(gl.getUniformLocation(scene, 'uFogDensity'), 0.000065);
    gl.uniform1f(gl.getUniformLocation(scene, 'uHalfWidth'), runwayWidth / 2);

    gl.enable(gl.POLYGON_OFFSET_FILL);
    gl.polygonOffset(1.0, 1.0);
    drawMesh(farMesh, 0);
    gl.disable(gl.POLYGON_OFFSET_FILL);
    drawMesh(terrainMesh, 0);
    drawMesh(runwayMesh, 1);
    drawMesh(treeMesh, 0);
    drawMesh(shadowMesh, 0);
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
