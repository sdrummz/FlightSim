import { lookAt, multiply, perspective } from '../math/mat4.js';
import { altitudeOf } from '../sim/frames.js';
import { cockpitTarget, createChase, updateChase } from './camera.js';
import { SUN_DIR } from './light.js';
import { buildAircraft, buildCity, buildField, buildRunways, buildShadow, buildTerrain, buildTrees, buildWater, VERTEX_STRIDE } from './mesh.js';
import { createOrigin, nedDirectionToRender, nedToRender, rebaseOrigin } from './origin.js';
import { buildDust, shakenPose } from './impact.js';
import { SCENE_FRAG, SCENE_VERT, SKY_FRAG, SKY_VERT } from './shade.js';

// Each finer mesh fades out before its own edge, and the camera recenters
// inside that margin, so the square boundary stays off screen. morphStep is
// the next lattice, which the fine step divides.
export const TERRAIN_LODS = [
  { name: 'near', half: 3600, step: 24, fade0: 2200, fade1: 3100, drift: 360, morphStep: 72 },
  { name: 'mid', half: 10500, step: 72, fade0: 5600, fade1: 9200, drift: 1000, morphStep: 216 },
  { name: 'far', half: 36000, step: 216, fade0: 19000, fade1: 32000, drift: 3000, morphStep: 0 },
];

export const TREE_RANGE = { half: 2500, step: 88, fade0: 1450, fade1: 1950, drift: 420 };
export const WATER_RANGE = { half: 11000, step: 120, fade0: 6400, fade1: 9800, drift: 800 };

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

function locations(gl, shader, names) {
  const map = {};
  for (const name of names) map[name] = gl.getUniformLocation(shader, name);
  return map;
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
  const skyLoc = locations(gl, sky, [
    'uForward', 'uRight', 'uUp', 'uSun', 'uAspect', 'uTan', 'uAltitude', 'uTime',
  ]);
  const sceneLoc = locations(gl, scene, [
    'uShift', 'uMode', 'uFade0', 'uFade1', 'uViewProj', 'uSun', 'uEye', 'uOriginEN',
    'uFogDensity', 'uAltitude', 'uHalfWidth', 'uTime',
  ]);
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
  const cityMesh = upload(gl, new Float32Array(VERTEX_STRIDE));
  const runwayMesh = upload(gl, new Float32Array(VERTEX_STRIDE));
  const aircraftMesh = upload(gl, new Float32Array(VERTEX_STRIDE));
  const shadowMesh = upload(gl, new Float32Array(VERTEX_STRIDE));
  const dustMesh = upload(gl, new Float32Array(VERTEX_STRIDE));

  const chase = createChase();
  let origin = createOrigin();
  let nearCenter = null;
  let midCenter = null;
  let farCenter = null;
  let treeCenter = null;
  let waterCenter = null;
  let nearOrigin = null;
  let midOrigin = null;
  let farOrigin = null;
  let treeOrigin = null;
  let waterOrigin = null;
  let fieldOrigin = null;
  let cityOrigin = null;
  let initialized = false;
  let worldId = '';
  let clock = 0;

  function drawMesh(mesh, mode, fade0 = 0, fade1 = 0, builtOrigin = null) {
    const shift = builtOrigin ? nedToRender(builtOrigin, origin) : { x: 0, y: 0, z: 0 };
    gl.uniform3f(sceneLoc.uShift, shift.x, shift.y, shift.z);
    gl.uniform1i(sceneLoc.uMode, mode);
    gl.uniform1f(sceneLoc.uFade0, fade0);
    gl.uniform1f(sceneLoc.uFade1, fade1);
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
      nearOrigin = null;
      midOrigin = null;
      farOrigin = null;
      treeOrigin = null;
      waterOrigin = null;
      fieldOrigin = null;
      cityOrigin = null;
      initialized = false;
      for (const mesh of [terrainMesh, midMesh, farMesh, treeMesh, waterMesh, fieldMesh, cityMesh, runwayMesh]) {
        mesh.count = 0;
      }
    }
    if (!initialized) {
      origin = createOrigin(state.position);
      initialized = true;
    }
    const runwayWidth = world.airports[0].runways[0].width;
    origin = rebaseOrigin(origin, state.position);
    updateChase(chase, state, dt, world);

    // One heavy mesh per frame. A recenter used to rebuild every lattice,
    // the trees, and the water together, and the stalled time came back as
    // a lunge. Meshes stay in the origin they were built with; the shader
    // shifts them until the next quiet rebuild.
    const driftOf = (center) => (center
      ? Math.hypot(state.position.x - center.x, state.position.y - center.y)
      : 1e12);
    const [nearLod, midLod, farLod] = TERRAIN_LODS;
    const jobs = [];
    let rebuilt = null;
    if (driftOf(nearCenter) > nearLod.drift) {
      jobs.push({
        name: 'near',
        distance: driftOf(nearCenter) / nearLod.drift,
        run: () => {
          const near = buildTerrain(world, state.position, origin, nearLod.half, nearLod.step, {
            fade0: nearLod.fade0,
            morphStep: nearLod.morphStep,
            margin: nearLod.drift,
          });
          refresh(gl, terrainMesh, near.vertices, near.indices);
          nearCenter = near.center;
          nearOrigin = origin;
        },
      });
    }
    if (driftOf(midCenter) > midLod.drift) {
      jobs.push({
        name: 'mid',
        distance: driftOf(midCenter) / midLod.drift,
        run: () => {
          const mid = buildTerrain(world, state.position, origin, midLod.half, midLod.step, {
            fade0: midLod.fade0,
            morphStep: midLod.morphStep,
            margin: midLod.drift,
          });
          refresh(gl, midMesh, mid.vertices, mid.indices);
          midCenter = mid.center;
          midOrigin = origin;
        },
      });
    }
    if (driftOf(farCenter) > farLod.drift) {
      jobs.push({
        name: 'far',
        distance: driftOf(farCenter) / farLod.drift,
        run: () => {
          const far = buildTerrain(world, state.position, origin, farLod.half, farLod.step, {
            fade0: farLod.fade0,
            morphStep: farLod.morphStep,
            margin: farLod.drift,
          });
          refresh(gl, farMesh, far.vertices, far.indices);
          farCenter = far.center;
          farOrigin = origin;
        },
      });
    }
    if (driftOf(treeCenter) > TREE_RANGE.drift) {
      jobs.push({
        name: 'trees',
        distance: driftOf(treeCenter) / TREE_RANGE.drift,
        run: () => {
          const trees = buildTrees(world, state.position, origin, TREE_RANGE.half, TREE_RANGE.step);
          refresh(gl, treeMesh, trees.vertices);
          treeCenter = { x: state.position.x, y: state.position.y };
          treeOrigin = origin;
        },
      });
    }
    if (driftOf(waterCenter) > WATER_RANGE.drift) {
      jobs.push({
        name: 'water',
        distance: driftOf(waterCenter) / WATER_RANGE.drift,
        run: () => {
          const water = buildWater(world, state.position, origin, WATER_RANGE.half, WATER_RANGE.step);
          refresh(gl, waterMesh, water.vertices);
          waterCenter = { x: state.position.x, y: state.position.y };
          waterOrigin = origin;
        },
      });
    }
    if (!cityOrigin) {
      jobs.push({
        name: 'city',
        distance: 0.5,
        run: () => {
          refresh(gl, cityMesh, buildCity(world, origin).vertices);
          cityOrigin = origin;
        },
      });
    }
    if (jobs.length) {
      jobs.sort((a, b) => b.distance - a.distance);
      rebuilt = jobs[0].name ?? 'mesh';
      jobs[0].run();
    }
    if (!fieldOrigin) {
      refresh(gl, fieldMesh, buildField(world, origin).vertices);
      refresh(gl, runwayMesh, buildRunways(world, origin).vertices);
      fieldOrigin = origin;
    }

    const aircraft = buildAircraft(state, origin, steps, view, options);
    refresh(gl, aircraftMesh, aircraft.vertices);
    const shadow = buildShadow(state, world, origin);
    refresh(gl, shadowMesh, shadow.vertices);

    const crashAge = options.crashAge;
    if (crashAge >= 0) {
      refresh(gl, dustMesh, buildDust(world, origin, state.position, crashAge));
    } else if (dustMesh.count) {
      dustMesh.count = 0;
    }

    let pose = view === 'cockpit' ? cockpitTarget(state) : {
      position: chase.position,
      look: chase.look,
      up: chase.up,
    };
    if (crashAge >= 0) {
      pose = shakenPose(pose, crashAge);
      if (world?.height) {
        const ground = world.height(pose.position.x, pose.position.y);
        const altitude = -pose.position.z;
        if (altitude < ground + 1.2) {
          pose = {
            ...pose,
            position: { ...pose.position, z: -(ground + 1.2) },
          };
        }
      }
    }
    const eye = nedToRender(pose.position, origin);
    const target = nedToRender(pose.look, origin);
    const up = nedDirectionToRender(pose.up);
    const viewMatrix = lookAt(eye, target, up);
    const aspect = gl.drawingBufferWidth / Math.max(1, gl.drawingBufferHeight);
    const fov = view === 'cockpit' ? 75 * Math.PI / 180 : 60 * Math.PI / 180;
    const near = view === 'cockpit' ? 0.12 : 0.4;
    const projection = perspective(fov, aspect, near, 72000);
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
    gl.uniform3f(skyLoc.uForward, forward.x, forward.y, forward.z);
    gl.uniform3f(skyLoc.uRight, right.x, right.y, right.z);
    gl.uniform3f(skyLoc.uUp, camUp.x, camUp.y, camUp.z);
    gl.uniform3f(skyLoc.uSun, SUN_DIR.x, SUN_DIR.y, SUN_DIR.z);
    gl.uniform1f(skyLoc.uAspect, aspect);
    gl.uniform1f(skyLoc.uTan, Math.tan(fov / 2));
    gl.uniform1f(skyLoc.uAltitude, altitude);
    gl.uniform1f(skyLoc.uTime, clock);
    gl.depthMask(false);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.depthMask(true);

    gl.useProgram(scene);
    gl.uniformMatrix4fv(sceneLoc.uViewProj, false, viewProj);
    gl.uniform3f(sceneLoc.uSun, SUN_DIR.x, SUN_DIR.y, SUN_DIR.z);
    gl.uniform3f(sceneLoc.uEye, eye.x, eye.y, eye.z);
    gl.uniform2f(sceneLoc.uOriginEN, origin.y, origin.x);
    gl.uniform1f(sceneLoc.uFogDensity, 0.000078);
    gl.uniform1f(sceneLoc.uAltitude, altitude);
    gl.uniform1f(sceneLoc.uHalfWidth, runwayWidth / 2);
    gl.uniform1f(sceneLoc.uTime, clock);
    clock += Math.min(Math.max(dt, 0), 0.05);

    const [nearLodDraw, midLodDraw, farLodDraw] = TERRAIN_LODS;
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.enable(gl.POLYGON_OFFSET_FILL);
    gl.polygonOffset(2.5, 2.5);
    drawMesh(farMesh, 0, farLodDraw.fade0, farLodDraw.fade1, farOrigin);
    gl.polygonOffset(1.2, 1.2);
    drawMesh(midMesh, 0, midLodDraw.fade0, midLodDraw.fade1, midOrigin);
    gl.disable(gl.POLYGON_OFFSET_FILL);
    drawMesh(terrainMesh, 0, nearLodDraw.fade0, nearLodDraw.fade1, nearOrigin);
    gl.disable(gl.BLEND);
    drawMesh(cityMesh, 7, 0, 0, cityOrigin);
    drawMesh(fieldMesh, 4, 0, 0, fieldOrigin);
    drawMesh(runwayMesh, 1, 0, 0, fieldOrigin);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    drawMesh(waterMesh, 2, WATER_RANGE.fade0, WATER_RANGE.fade1, waterOrigin);
    gl.depthMask(true);
    drawMesh(treeMesh, 6, TREE_RANGE.fade0, TREE_RANGE.fade1, treeOrigin);
    gl.depthMask(false);
    drawMesh(shadowMesh, 5);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    drawMesh(aircraftMesh, 3);
    if (dustMesh.count > 0) {
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.depthMask(false);
      drawMesh(dustMesh, 8);
      gl.depthMask(true);
      gl.disable(gl.BLEND);
    }
    gl.bindVertexArray(null);

    return {
      origin: { ...origin },
      camera: { ...pose.position },
      view,
      rebuilt,
      error: gl.getError(),
    };
  }

  return { draw };
}
