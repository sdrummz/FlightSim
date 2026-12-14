import { complex } from '../aircraft/complex.js';
import { jet } from '../aircraft/jet.js';
import { trainer } from '../aircraft/trainer.js';
import { bodyToNed } from '../sim/frames.js';
import { complexAirframePanels, jetAirframePanels, trainerAirframePanels } from './airframe.js';
import { nedToRender } from './origin.js';

export function runwayCorners(runway) {
  const heading = runway.heading * Math.PI / 180;
  const dir = { x: Math.cos(heading), y: Math.sin(heading) };
  const right = { x: -Math.sin(heading), y: Math.cos(heading) };
  const half = runway.width / 2;
  const start = runway.threshold;
  const end = {
    x: start.x + dir.x * runway.length,
    y: start.y + dir.y * runway.length,
  };
  return {
    heading,
    dir,
    right,
    corners: [
      { x: start.x - right.x * half, y: start.y - right.y * half, across: -half, along: 0 },
      { x: start.x + right.x * half, y: start.y + right.y * half, across: half, along: 0 },
      { x: end.x + right.x * half, y: end.y + right.y * half, across: half, along: runway.length },
      { x: end.x - right.x * half, y: end.y - right.y * half, across: -half, along: runway.length },
    ],
  };
}

function pushVertex(list, position, normal, color, uv = [0, 0]) {
  list.push(position.x, position.y, position.z, normal.x, normal.y, normal.z, color[0], color[1], color[2], uv[0], uv[1]);
}

function faceNormal(a, b, c) {
  const ux = b.x - a.x;
  const uy = b.y - a.y;
  const uz = b.z - a.z;
  const vx = c.x - a.x;
  const vy = c.y - a.y;
  const vz = c.z - a.z;
  const nx = uy * vz - uz * vy;
  const ny = uz * vx - ux * vz;
  const nz = ux * vy - uy * vx;
  const len = Math.hypot(nx, ny, nz) || 1;
  return { x: nx / len, y: ny / len, z: nz / len };
}

function mixColor(a, b, t) {
  return [
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
    a[2] + (b[2] - a[2]) * t,
  ];
}

export function terrainColor(height, slope, x = 0, y = 0) {
  if (height < 1.5) {
    const depth = Math.max(0, Math.min(1, (1.5 - height) / 22));
    return mixColor([0.32, 0.58, 0.60], [0.04, 0.16, 0.34], depth);
  }
  const t = Math.max(0, Math.min(1, (height - 4) / 36));
  let r = 0.27 + 0.28 * t;
  let g = 0.48 - 0.16 * t;
  let b = 0.22 + 0.04 * t;
  const steep = Math.max(0, Math.min(1, slope / 0.7));
  r = r * (1 - steep) + 0.40 * steep;
  g = g * (1 - steep) + 0.36 * steep;
  b = b * (1 - steep) + 0.31 * steep;
  if (height > 80) {
    const rock = Math.max(0, Math.min(1, (height - 80) / 180));
    const snow = Math.max(0, Math.min(1, (height - 280) / 180));
    r = r * (1 - rock) + 0.48 * rock;
    g = g * (1 - rock) + 0.44 * rock;
    b = b * (1 - rock) + 0.38 * rock;
    r = r * (1 - snow) + 0.93 * snow;
    g = g * (1 - snow) + 0.94 * snow;
    b = b * (1 - snow) + 0.96 * snow;
    return [r, g, b];
  }
  if (height < 5.5 && slope < 0.2) {
    const beach = Math.max(0, Math.min(1, (height - 1.5) / 3.6));
    return mixColor([0.76, 0.68, 0.46], [r, g, b], beach);
  }
  const n = cellHash(Math.round(x / 17), Math.round(y / 17));
  const k = 0.9 + 0.18 * n;
  return [r * k, g * k, b * k];
}

export function buildTerrain(world, center, origin, half = 4200, step = 50) {
  const startX = Math.round(center.x / step) * step - half;
  const startY = Math.round(center.y / step) * step - half;
  const count = Math.round((half * 2) / step);
  const verts = [];
  const indices = [];
  const rows = count + 1;

  for (let i = 0; i <= count; i += 1) {
    for (let j = 0; j <= count; j += 1) {
      const x = startX + i * step;
      const y = startY + j * step;
      const height = world.height(x, y);
      const dNorth = (world.height(x + step, y) - world.height(x - step, y)) / (2 * step);
      const dEast = (world.height(x, y + step) - world.height(x, y - step)) / (2 * step);
      const slope = Math.hypot(dNorth, dEast);
      const normal = { x: -dEast, y: 1, z: dNorth };
      const len = Math.hypot(normal.x, normal.y, normal.z) || 1;
      normal.x /= len;
      normal.y /= len;
      normal.z /= len;
      const position = nedToRender({ x, y, z: -height }, origin);
      const color = terrainColor(height, slope, x, y);
      pushVertex(verts, position, normal, color);
    }
  }

  for (let i = 0; i < count; i += 1) {
    for (let j = 0; j < count; j += 1) {
      const a = i * rows + j;
      const b = a + 1;
      const c = a + rows;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }

  return {
    vertices: new Float32Array(verts),
    indices: new Uint32Array(indices),
    center: { x: startX + half, y: startY + half },
    origin: { ...origin },
  };
}

function cellHash(ix, iy) {
  let n = Math.imul(ix | 0, 374761393) ^ Math.imul(iy | 0, 668265263);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return (n >>> 0) / 4294967296;
}

function onRunway(world, x, y) {
  for (const airport of world.airports ?? []) {
    for (const runway of airport.runways ?? []) {
      const heading = runway.heading * Math.PI / 180;
      const dx = x - runway.threshold.x;
      const dy = y - runway.threshold.y;
      const along = dx * Math.cos(heading) + dy * Math.sin(heading);
      const across = -dx * Math.sin(heading) + dy * Math.cos(heading);
      const side = runway.width / 2 + 40;
      if (along > -80 && along < runway.length + 80 && Math.abs(across) < side) return true;
    }
  }
  return false;
}

// Scattered trees on gentle ground, off the pavement and out of the water.
export function treeSites(world, center, half = 1800, step = 70) {
  const startX = Math.round(center.x / step) * step - half;
  const startY = Math.round(center.y / step) * step - half;
  const count = Math.round((half * 2) / step);
  const sites = [];
  for (let i = 0; i <= count; i += 1) {
    for (let j = 0; j <= count; j += 1) {
      const ix = Math.round((startX + i * step) / step);
      const iy = Math.round((startY + j * step) / step);
      if (cellHash(ix, iy) > 0.42) continue;
      const x = startX + i * step + (cellHash(ix + 19, iy) - 0.5) * step * 0.65;
      const y = startY + j * step + (cellHash(ix, iy + 19) - 0.5) * step * 0.65;
      const ground = world.height(x, y);
      if (ground < 2 || onRunway(world, x, y)) continue;
      const dNorth = (world.height(x + 24, y) - world.height(x - 24, y)) / 48;
      const dEast = (world.height(x, y + 24) - world.height(x, y - 24)) / 48;
      if (Math.hypot(dNorth, dEast) > 0.32) continue;
      sites.push({
        x,
        y,
        ground,
        scale: 0.75 + cellHash(ix + 3, iy + 7) * 0.85,
        tint: cellHash(ix + 5, iy + 11),
      });
    }
  }
  return sites;
}

export function buildRunway(runway, world, origin) {
  const built = runwayCorners(runway);
  const elevation = world.height(runway.threshold.x, runway.threshold.y) + 0.06;
  const points = built.corners.map((corner) => ({
    ...nedToRender({ x: corner.x, y: corner.y, z: -elevation }, origin),
    across: corner.across,
    along: corner.along,
  }));
  const normal = { x: 0, y: 1, z: 0 };
  const color = [runway.length, runway.width, 0];
  const verts = [];
  const order = [0, 1, 2, 0, 2, 3];
  for (const index of order) {
    const point = points[index];
    pushVertex(verts, point, normal, color, [point.across, point.along]);
  }
  return { vertices: new Float32Array(verts), count: 6 };
}

const WATER_LEVEL = 0.4;

// A translucent sheet over seabed that sits below the shore.
export function buildWater(world, center, origin, half = 6400, step = 70) {
  const startX = Math.round(center.x / step) * step - half;
  const startY = Math.round(center.y / step) * step - half;
  const count = Math.round((half * 2) / step);
  const verts = [];
  const normal = { x: 0, y: 1, z: 0 };
  for (let i = 0; i < count; i += 1) {
    for (let j = 0; j < count; j += 1) {
      const x0 = startX + i * step;
      const y0 = startY + j * step;
      const bed = world.height(x0 + step * 0.5, y0 + step * 0.5);
      if (bed > 1.15) continue;
      const depth = Math.max(0, Math.min(1, (1.15 - bed) / 16));
      const shallow = [0.34, 0.62, 0.66];
      const deep = [0.04, 0.18, 0.36];
      const color = [
        shallow[0] + (deep[0] - shallow[0]) * depth,
        shallow[1] + (deep[1] - shallow[1]) * depth,
        shallow[2] + (deep[2] - shallow[2]) * depth,
      ];
      const corners = [
        [x0, y0],
        [x0, y0 + step],
        [x0 + step, y0 + step],
        [x0 + step, y0],
      ].map(([x, y]) => nedToRender({ x, y, z: -WATER_LEVEL }, origin));
      const order = [0, 1, 2, 0, 2, 3];
      for (const index of order) {
        pushVertex(verts, corners[index], normal, color, [depth, 0]);
      }
    }
  }
  if (verts.length === 0) {
    pushVertex(verts, { x: 0, y: -10000, z: 0 }, normal, [0, 0, 0], [0, 0]);
    pushVertex(verts, { x: 0, y: -10000, z: 0 }, normal, [0, 0, 0], [0, 0]);
    pushVertex(verts, { x: 0, y: -10000, z: 0 }, normal, [0, 0, 0], [0, 0]);
  }
  return { vertices: new Float32Array(verts) };
}

export function buildRunways(world, origin) {
  const chunks = [];
  let length = 0;
  for (const airport of world.airports ?? []) {
    for (const runway of airport.runways) {
      const built = buildRunway(runway, world, origin);
      chunks.push(built.vertices);
      length += built.vertices.length;
    }
  }
  const vertices = new Float32Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    vertices.set(chunk, offset);
    offset += chunk.length;
  }
  return { vertices };
}

function addTriangle(verts, a, b, c, color) {
  const normal = faceNormal(a, b, c);
  pushVertex(verts, a, normal, color);
  pushVertex(verts, b, normal, color);
  pushVertex(verts, c, normal, color);
}

function addQuad(verts, a, b, c, d, color) {
  addTriangle(verts, a, b, c, color);
  addTriangle(verts, a, c, d, color);
}

function addCone(verts, tip, radius, height, sides, color) {
  const baseY = tip.y - height;
  for (let i = 0; i < sides; i += 1) {
    const a0 = (i / sides) * Math.PI * 2;
    const a1 = ((i + 1) / sides) * Math.PI * 2;
    const b0 = { x: tip.x + Math.cos(a0) * radius, y: baseY, z: tip.z + Math.sin(a0) * radius };
    const b1 = { x: tip.x + Math.cos(a1) * radius, y: baseY, z: tip.z + Math.sin(a1) * radius };
    addTriangle(verts, tip, b0, b1, color);
  }
}

const ICO_VERTICES = [
  [-1, 1.618, 0], [1, 1.618, 0], [-1, -1.618, 0], [1, -1.618, 0],
  [0, -1, 1.618], [0, 1, 1.618], [0, -1, -1.618], [0, 1, -1.618],
  [1.618, 0, -1], [1.618, 0, 1], [-1.618, 0, -1], [-1.618, 0, 1],
].map((vertex) => {
  const length = Math.hypot(vertex[0], vertex[1], vertex[2]);
  return [vertex[0] / length, vertex[1] / length, vertex[2] / length];
});

const ICO_FACES = [
  [0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11],
  [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8],
  [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9],
  [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1],
];

function addBlob(verts, center, rx, ry, rz, color) {
  const point = (index) => ({
    x: center.x + ICO_VERTICES[index][0] * rx,
    y: center.y + ICO_VERTICES[index][1] * ry,
    z: center.z + ICO_VERTICES[index][2] * rz,
  });
  for (const face of ICO_FACES) {
    addTriangle(verts, point(face[0]), point(face[1]), point(face[2]), color);
  }
}

function addMast(verts, base, height, radiusBottom, radiusTop, sides, color) {
  for (let i = 0; i < sides; i += 1) {
    const a0 = (i / sides) * Math.PI * 2;
    const a1 = ((i + 1) / sides) * Math.PI * 2;
    const b0 = {
      x: base.x + Math.cos(a0) * radiusBottom,
      y: base.y,
      z: base.z + Math.sin(a0) * radiusBottom,
    };
    const b1 = {
      x: base.x + Math.cos(a1) * radiusBottom,
      y: base.y,
      z: base.z + Math.sin(a1) * radiusBottom,
    };
    const t0 = {
      x: base.x + Math.cos(a0) * radiusTop,
      y: base.y + height,
      z: base.z + Math.sin(a0) * radiusTop,
    };
    const t1 = {
      x: base.x + Math.cos(a1) * radiusTop,
      y: base.y + height,
      z: base.z + Math.sin(a1) * radiusTop,
    };
    addTriangle(verts, b0, t0, t1, color);
    addTriangle(verts, b0, t1, b1, color);
  }
}

function addTree(verts, origin, site) {
  const base = nedToRender({ x: site.x, y: site.y, z: -(site.ground + 0.04) }, origin);
  const scale = 0.85 + site.scale;
  const trunk = [0.40, 0.27, 0.15];
  const lean = (site.tint - 0.5) * 0.9;
  if (site.ground > 48 || site.tint > 0.78) {
    const trunkH = 1.6 * scale;
    addMast(verts, base, trunkH, 0.22 * scale, 0.1 * scale, 6, trunk);
    const leaf = [0.09, 0.30, 0.15];
    const upper = [0.16, 0.40, 0.18];
    addCone(verts, {
      x: base.x, y: base.y + trunkH + 3.1 * scale, z: base.z,
    }, 2.3 * scale, 3.5 * scale, 7, leaf);
    addCone(verts, {
      x: base.x, y: base.y + trunkH + 5.2 * scale, z: base.z,
    }, 1.55 * scale, 2.8 * scale, 7, upper);
    addCone(verts, {
      x: base.x, y: base.y + trunkH + 6.8 * scale, z: base.z,
    }, 0.75 * scale, 2.0 * scale, 6, upper);
    return;
  }
  const trunkH = 2.4 * scale;
  addMast(verts, base, trunkH, 0.32 * scale, 0.16 * scale, 6, trunk);
  const leaf = site.tint > 0.45 ? [0.18, 0.46, 0.16] : [0.12, 0.34, 0.13];
  const crown = {
    x: base.x + lean,
    y: base.y + trunkH + 1.5 * scale,
    z: base.z + lean * 0.4,
  };
  addBlob(verts, crown, 2.6 * scale, 1.8 * scale, 2.3 * scale, leaf);
  addBlob(verts, {
    x: crown.x + 0.8 * scale,
    y: crown.y + 1.05 * scale,
    z: crown.z - 0.55 * scale,
  }, 1.7 * scale, 1.35 * scale, 1.55 * scale, [
    Math.min(1, leaf[0] + 0.04),
    Math.min(1, leaf[1] + 0.06),
    leaf[2],
  ]);
}

export function buildTrees(world, center, origin, half = 1800, step = 70) {
  const verts = [];
  const sites = treeSites(world, center, half, step);
  for (const site of sites) addTree(verts, origin, site);
  return { vertices: new Float32Array(verts), count: sites.length };
}

function runwayBasis(runway) {
  const heading = runway.heading * Math.PI / 180;
  return {
    dir: { x: Math.cos(heading), y: Math.sin(heading) },
    right: { x: -Math.sin(heading), y: Math.cos(heading) },
  };
}

function fieldPoint(runway, along, across, altitude, origin) {
  const { dir, right } = runwayBasis(runway);
  const north = runway.threshold.x + dir.x * along + right.x * across;
  const east = runway.threshold.y + dir.y * along + right.y * across;
  return nedToRender({ x: north, y: east, z: -altitude }, origin);
}

function addStrip(verts, runway, world, origin, along0, along1, across0, across1, lift, color) {
  const ground = world.height(runway.threshold.x, runway.threshold.y) + lift;
  const a = fieldPoint(runway, along0, across0, ground, origin);
  const b = fieldPoint(runway, along0, across1, ground, origin);
  const c = fieldPoint(runway, along1, across1, ground, origin);
  const d = fieldPoint(runway, along1, across0, ground, origin);
  addQuad(verts, a, b, c, d, color);
}

function addBuilding(verts, runway, world, origin, spec) {
  const { dir, right } = runwayBasis(runway);
  const north = runway.threshold.x + dir.x * spec.along + right.x * spec.across;
  const east = runway.threshold.y + dir.y * spec.along + right.y * spec.across;
  const floor = world.height(north, east) + 0.1;
  const depth = spec.depth / 2;
  const width = spec.width / 2;
  const wall = spec.wall;
  const peak = spec.peak;
  const p = (da, dc, up) => fieldPoint(runway, spec.along + da, spec.across + dc, floor + up, origin);
  const s00 = p(-depth, -width, 0);
  const s01 = p(-depth, width, 0);
  const s10 = p(depth, -width, 0);
  const s11 = p(depth, width, 0);
  const e00 = p(-depth, -width, wall);
  const e01 = p(-depth, width, wall);
  const e10 = p(depth, -width, wall);
  const e11 = p(depth, width, wall);
  const ridge0 = p(-depth, 0, peak);
  const ridge1 = p(depth, 0, peak);
  const wallColor = spec.wallColor;
  const roofColor = spec.roofColor;
  addQuad(verts, s00, s10, e10, e00, wallColor);
  addQuad(verts, s11, s01, e01, e11, wallColor);
  addQuad(verts, s01, s00, e00, e01, wallColor);
  addQuad(verts, s10, s11, e11, e10, wallColor);
  addQuad(verts, e00, e10, ridge1, ridge0, roofColor);
  addQuad(verts, e11, e01, ridge0, ridge1, roofColor);
  const inner = spec.across > 0 ? -width : width;
  const doorOut = spec.across > 0 ? -0.08 : 0.08;
  const d0 = p(-depth * 0.35, inner + doorOut, 0.05);
  const d1 = p(depth * 0.35, inner + doorOut, 0.05);
  const d2 = p(depth * 0.35, inner + doorOut, wall * 0.72);
  const d3 = p(-depth * 0.35, inner + doorOut, wall * 0.72);
  addQuad(verts, d0, d1, d2, d3, spec.doorColor);
}

function addWindsock(verts, runway, world, origin) {
  const along = 78;
  const across = -(runway.width / 2 + 14);
  const { dir, right } = runwayBasis(runway);
  const north = runway.threshold.x + dir.x * along + right.x * across;
  const east = runway.threshold.y + dir.y * along + right.y * across;
  const ground = world.height(north, east) + 0.05;
  const base = fieldPoint(runway, along, across, ground, origin);
  addMast(verts, base, 6.2, 0.08, 0.05, 5, [0.72, 0.73, 0.75]);
  const mouth = fieldPoint(runway, along + 0.15, across, ground + 6.15, origin);
  const end = fieldPoint(runway, along + 2.5, across, ground + 5.35, origin);
  const axis = {
    x: end.x - mouth.x,
    y: end.y - mouth.y,
    z: end.z - mouth.z,
  };
  const length = Math.hypot(axis.x, axis.y, axis.z) || 1;
  axis.x /= length;
  axis.y /= length;
  axis.z /= length;
  const hint = Math.abs(axis.y) < 0.85 ? { x: 0, y: 1, z: 0 } : { x: 1, y: 0, z: 0 };
  const u = faceNormal(mouth, {
    x: mouth.x + axis.x,
    y: mouth.y + axis.y,
    z: mouth.z + axis.z,
  }, {
    x: mouth.x + hint.x,
    y: mouth.y + hint.y,
    z: mouth.z + hint.z,
  });
  const v = {
    x: axis.y * u.z - axis.z * u.y,
    y: axis.z * u.x - axis.x * u.z,
    z: axis.x * u.y - axis.y * u.x,
  };
  const orange = [0.9, 0.42, 0.12];
  const sides = 6;
  for (let i = 0; i < sides; i += 1) {
    const a0 = (i / sides) * Math.PI * 2;
    const a1 = ((i + 1) / sides) * Math.PI * 2;
    const ring = (center, radius, angle) => ({
      x: center.x + (u.x * Math.cos(angle) + v.x * Math.sin(angle)) * radius,
      y: center.y + (u.y * Math.cos(angle) + v.y * Math.sin(angle)) * radius,
      z: center.z + (u.z * Math.cos(angle) + v.z * Math.sin(angle)) * radius,
    });
    addTriangle(verts, ring(mouth, 0.38, a0), ring(end, 0.12, a0), ring(end, 0.12, a1), orange);
    addTriangle(verts, ring(mouth, 0.38, a0), ring(end, 0.12, a1), ring(mouth, 0.38, a1), orange);
  }
}

// Shoulders, a ramp, a hangar, and a windsock, so a runway start is a field.
export function buildField(world, origin) {
  const verts = [];
  const gravel = [0.55, 0.5, 0.4];
  const apron = [0.32, 0.32, 0.33];
  const wall = [0.78, 0.74, 0.66];
  const roof = [0.45, 0.32, 0.26];
  const door = [0.18, 0.22, 0.26];
  for (const airport of world.airports ?? []) {
    for (const runway of airport.runways ?? []) {
      const half = runway.width / 2;
      addStrip(verts, runway, world, origin, -30, runway.length + 30, -(half + 14), -(half - 0.6), 0.03, gravel);
      addStrip(verts, runway, world, origin, -30, runway.length + 30, half - 0.6, half + 14, 0.03, gravel);
      const side = half + 22;
      addStrip(verts, runway, world, origin, 150, 250, half + 0.4, side + 8, 0.05, apron);
      addBuilding(verts, runway, world, origin, {
        along: 200,
        across: side,
        depth: 18,
        width: 14,
        wall: 5.2,
        peak: 7.6,
        wallColor: wall,
        roofColor: roof,
        doorColor: door,
      });
      addBuilding(verts, runway, world, origin, {
        along: 280,
        across: side + 2,
        depth: 10,
        width: 8,
        wall: 3.6,
        peak: 5.2,
        wallColor: [0.7, 0.72, 0.74],
        roofColor: [0.35, 0.38, 0.4],
        doorColor: door,
      });
      addWindsock(verts, runway, world, origin);
    }
  }
  if (verts.length === 0) {
    const hidden = { x: 0, y: -10000, z: 0 };
    addTriangle(verts, hidden, hidden, hidden, [0, 0, 0]);
  }
  return { vertices: new Float32Array(verts) };
}

export function trainerPanels(steps = 0, view = 'chase', options = {}) {
  return trainerAirframePanels(steps, view, { ...options, aircraft: trainer });
}

function complexPanels(steps = 0, view = 'chase', options = {}) {
  return complexAirframePanels(steps, view, { ...options, aircraft: complex });
}

function jetPanels(view = 'chase', options = {}) {
  return jetAirframePanels(view, { ...options, aircraft: jet });
}

export function aircraftPanels(aircraft, steps = 0, view = 'chase', options = {}) {
  if (aircraft?.id === 'jet') return jetPanels(view, options);
  if (aircraft?.id === 'complex') return complexPanels(steps, view, options);
  return trainerPanels(steps, view, options);
}

export function buildAircraft(state, origin, steps = 0, view = 'chase', options = {}) {
  const panels = aircraftPanels(state.aircraft, steps, view, {
    flaps: options.flaps ?? state.controls?.flaps ?? 'clean',
    gearDown: options.gearDown ?? state.controls?.gearDown ?? true,
  });
  const verts = [];
  for (let i = 0; i < panels.length; i += 11) {
    const body = { x: panels[i], y: panels[i + 1], z: panels[i + 2] };
    const normalBody = { x: panels[i + 3], y: panels[i + 4], z: panels[i + 5] };
    const ned = bodyToNed(state.attitude, body);
    const normalNed = bodyToNed(state.attitude, normalBody);
    const position = nedToRender({
      x: state.position.x + ned.x,
      y: state.position.y + ned.y,
      z: state.position.z + ned.z,
    }, origin);
    const normal = {
      x: normalNed.y,
      y: -normalNed.z,
      z: -normalNed.x,
    };
    pushVertex(verts, position, normal, [panels[i + 6], panels[i + 7], panels[i + 8]]);
  }
  return { vertices: new Float32Array(verts), count: verts.length / 11 };
}

export function buildShadow(state, world, origin) {
  const ground = world.height(state.position.x, state.position.y) + 0.04;
  const altitude = -state.position.z;
  const height = Math.max(0, altitude - ground);
  const size = 3.2 + Math.min(6, height * 0.08);
  const shade = Math.max(0.12, 0.28 - height * 0.004);
  const color = [shade, shade, shade * 0.9];
  const normal = { x: 0, y: 1, z: 0 };
  const corners = [
    [-size, -size * 0.55],
    [size, -size * 0.55],
    [size, size * 0.55],
    [-size, size * 0.55],
  ].map(([north, east]) => nedToRender({
    x: state.position.x + north,
    y: state.position.y + east,
    z: -ground,
  }, origin));
  const verts = [];
  for (const index of [0, 1, 2, 0, 2, 3]) {
    pushVertex(verts, corners[index], normal, color);
  }
  return { vertices: new Float32Array(verts), count: 6 };
}

export const VERTEX_STRIDE = 11;
