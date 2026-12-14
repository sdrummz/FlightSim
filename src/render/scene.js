import { lookAt, multiply, perspective } from '../math/mat4.js';
import { altitudeOf } from '../sim/frames.js';
import { cockpitTarget, createChase, updateChase } from './camera.js';
import { buildAircraft, buildField, buildRunways, buildShadow, buildTerrain, buildTrees, buildWater, VERTEX_STRIDE } from './mesh.js';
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
uniform float uTime;
out vec4 fragColor;
float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = hash(i);
  float b = hash(i + vec2(1.0, 0.0));
  float c = hash(i + vec2(0.0, 1.0));
  float d = hash(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
float fbm(vec2 p) {
  float value = 0.0;
  float weight = 0.5;
  for (int i = 0; i < 5; i++) {
    value += weight * noise(p);
    p = p * 2.07 + vec2(1.7, 9.2);
    weight *= 0.5;
  }
  return value;
}
void main() {
  vec3 dir = normalize(uForward + uRight * vNdc.x * uAspect * uTan + uUp * vNdc.y * uTan);
  float alt = clamp(uAltitude / 4500.0, 0.0, 1.0);
  vec3 horizon = mix(vec3(0.78, 0.84, 0.88), vec3(0.55, 0.68, 0.82), alt);
  vec3 zenith = mix(vec3(0.16, 0.40, 0.82), vec3(0.04, 0.16, 0.46), alt);
  float skyT = pow(clamp(dir.y, 0.0, 1.0), 0.45);
  vec3 color = mix(horizon, zenith, skyT);
  vec3 sunDir = normalize(vec3(0.35, 0.82, 0.28));
  float facing = max(dot(dir, sunDir), 0.0);
  color += vec3(1.0, 0.72, 0.42) * pow(facing, 4.0) * 0.22 * (1.0 - skyT);
  color += vec3(1.0, 0.96, 0.82) * pow(facing, 180.0);
  color += vec3(1.0, 0.86, 0.55) * pow(facing, 8.0) * 0.22;
  if (dir.y > 0.0) {
    vec2 p = dir.xz / (dir.y + 0.18);
    p += vec2(uTime * 0.012, uTime * 0.004);
    float deck = fbm(p * 0.42);
    float clouds = smoothstep(0.50, 0.72, deck);
    float high = fbm(p * 1.15 + vec2(4.0, 2.0));
    float cirrus = smoothstep(0.62, 0.84, high) * 0.45;
    float fade = smoothstep(0.0, 0.16, dir.y);
    float shade = 0.72 + 0.28 * facing;
    vec3 cumulus = vec3(0.97, 0.98, 0.99) * shade;
    cumulus = mix(vec3(0.62, 0.68, 0.76), cumulus, 0.55 + 0.45 * facing);
    color = mix(color, cumulus, clamp(clouds, 0.0, 0.9) * fade);
    color = mix(color, vec3(0.96, 0.97, 0.99), cirrus * fade * (1.0 - clouds));
  }
  if (dir.y < 0.0) color = mix(horizon, vec3(0.30, 0.40, 0.34), clamp(-dir.y * 1.6, 0.0, 1.0));
  fragColor = vec4(color, 1.0);
}`;

const SCENE_VERT = `#version 300 es
precision highp float;
precision highp int;
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec3 aColor;
layout(location = 3) in vec2 aUv;
uniform mat4 uViewProj;
uniform float uTime;
uniform int uMode;
out vec3 vNormal;
out vec3 vColor;
out vec3 vPos;
out vec2 vUv;
void main() {
  vNormal = aNormal;
  vColor = aColor;
  vUv = aUv;
  vec3 pos = aPos;
  if (uMode == 2) {
    float swell = sin(aPos.x * 0.16 + uTime * 1.15) * sin(aPos.z * 0.13 - uTime * 0.8);
    pos.y += swell * 0.04;
  }
  vPos = pos;
  gl_Position = uViewProj * vec4(pos, 1.0);
}`;

const SCENE_FRAG = `#version 300 es
precision highp float;
precision highp int;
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
uniform float uTime;
out vec4 fragColor;
float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}
void main() {
  vec3 color = vColor;
  float alpha = 1.0;
  if (uMode == 0) {
    float grit = hash(floor(vPos.xz * 0.9));
    float fine = hash(floor(vPos.xz * 3.6 + vec2(4.0, 1.0)));
    color *= 0.86 + 0.18 * grit + 0.08 * fine;
  }
  if (uMode == 1) {
    float len = max(vColor.r, 1.0);
    float halfW = max(vColor.g * 0.5, uHalfWidth);
    float grain = hash(vec2(floor(vUv.x * 1.5), floor(vUv.y * 0.32)));
    vec3 asphalt = vec3(0.15, 0.15, 0.16) * (0.88 + 0.18 * grain);
    float edge = step(halfW - 0.45, abs(vUv.x));
    float dash = step(0.58, fract(vUv.y / 20.0));
    float center = step(abs(vUv.x), 0.2) * dash;
    float stripe = step(0.42, fract((vUv.x + halfW) / 2.7));
    float keysNear = step(12.0, vUv.y) * step(vUv.y, 48.0);
    float keysFar = step(len - 48.0, vUv.y) * step(vUv.y, len - 12.0);
    float keys = max(keysNear, keysFar) * stripe * step(abs(vUv.x), halfW - 1.1);
    float aimSide = step(3.4, abs(vUv.x)) * step(abs(vUv.x), 10.0);
    float aim = step(260.0, vUv.y) * step(vUv.y, 330.0) * aimSide;
    float zone = step(150.0, vUv.y) * step(vUv.y, 190.0) * aimSide;
    float marks = max(max(edge, center), max(keys, max(aim, zone)));
    color = mix(asphalt, vec3(0.93, 0.93, 0.90), marks);
  }
  if (uMode == 2) {
    float depth = clamp(vUv.x, 0.0, 1.0);
    vec2 p = vPos.xz;
    float dx = cos(p.x * 0.16 + uTime * 1.15) * sin(p.y * 0.13 - uTime * 0.8);
    float dz = sin(p.x * 0.16 + uTime * 1.15) * cos(p.y * 0.13 - uTime * 0.8);
    vec3 n = normalize(vec3(-dx * 0.09, 1.0, -dz * 0.09));
    vec3 shallow = vec3(0.36, 0.66, 0.68);
    vec3 deep = vec3(0.03, 0.16, 0.34);
    vec3 water = mix(shallow, deep, depth);
    float foam = smoothstep(0.28, 0.02, depth);
    water = mix(water, vec3(0.86, 0.90, 0.92), foam * 0.72);
    vec3 viewDir = normalize(uEye - vPos);
    vec3 sunDir = normalize(uSun);
    float spec = pow(max(dot(n, normalize(sunDir + viewDir)), 0.0), 96.0);
    float fres = pow(1.0 - max(dot(n, viewDir), 0.0), 3.2);
    color = water + spec * vec3(1.0, 0.95, 0.82) + fres * vec3(0.62, 0.76, 0.88) * 0.45;
    alpha = mix(0.58, 0.9, max(fres, foam * 0.4));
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
  fragColor = vec4(mix(lit, uFog, clamp(fog, 0.0, 1.0)), alpha);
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
  const waterMesh = upload(gl, new Float32Array(VERTEX_STRIDE));
  const fieldMesh = upload(gl, new Float32Array(VERTEX_STRIDE));
  const runwayMesh = upload(gl, new Float32Array(VERTEX_STRIDE));
  const aircraftMesh = upload(gl, new Float32Array(VERTEX_STRIDE));
  const shadowMesh = upload(gl, new Float32Array(VERTEX_STRIDE));
  void empty;

  const chase = createChase();
  let origin = createOrigin();
  let terrainInfo = null;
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
      const water = buildWater(world, state.position, origin);
      refresh(gl, waterMesh, water.vertices);
      const field = buildField(world, origin);
      refresh(gl, fieldMesh, field.vertices);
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
    gl.uniform1f(gl.getUniformLocation(sky, 'uTime'), clock);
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
    gl.uniform1f(gl.getUniformLocation(scene, 'uTime'), clock);
    clock += Math.min(Math.max(dt, 0), 0.05);

    gl.enable(gl.POLYGON_OFFSET_FILL);
    gl.polygonOffset(1.0, 1.0);
    drawMesh(farMesh, 0);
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
    drawMesh(shadowMesh, 4);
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
