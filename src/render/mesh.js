import { complex } from '../aircraft/complex.js';
import { jet } from '../aircraft/jet.js';
import { trainer } from '../aircraft/trainer.js';
import { bodyToNed } from '../sim/frames.js';
import { complexAirframePanels, jetAirframePanels, trainerAirframePanels } from './airframe.js';
import { SUN_DIR } from './light.js';
import { nedDirectionToRender, nedToRender } from './origin.js';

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

// Broad color only. Grass, rock, sand, and snow stay smooth here.
// The shader adds fields, woods, and grain so the mesh is not a mosaic.
export function terrainColor(height, slope, x = 0, y = 0) {
  void x;
  void y;
  if (height < 1.5) {
    const depth = Math.max(0, Math.min(1, (1.5 - height) / 22));
    return mixColor([0.30, 0.55, 0.58], [0.03, 0.14, 0.32], depth);
  }
  const t = Math.max(0, Math.min(1, (height - 4) / 48));
  let r = 0.20 + 0.18 * t;
  let g = 0.40 - 0.10 * t;
  let b = 0.15 + 0.05 * t;
  const steep = Math.max(0, Math.min(1, slope / 0.62));
  r = r * (1 - steep) + 0.42 * steep;
  g = g * (1 - steep) + 0.38 * steep;
  b = b * (1 - steep) + 0.32 * steep;
  if (height > 90) {
    const rock = Math.max(0, Math.min(1, (height - 90) / 160));
    const snow = Math.max(0, Math.min(1, (height - 260) / 160));
    r = r * (1 - rock) + 0.50 * rock;
    g = g * (1 - rock) + 0.46 * rock;
    b = b * (1 - rock) + 0.40 * rock;
    r = r * (1 - snow) + 0.94 * snow;
    g = g * (1 - snow) + 0.95 * snow;
    b = b * (1 - snow) + 0.97 * snow;
    return [r, g, b];
  }
  if (height < 5.5 && slope < 0.2) {
    const beach = Math.max(0, Math.min(1, (height - 1.5) / 3.6));
    return mixColor([0.74, 0.66, 0.44], [r, g, b], beach);
  }
  return [r, g, b];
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
      const forest = cellHash(Math.round(ix / 5), Math.round(iy / 5) + 3);
      const gate = forest > 0.58 ? 0.72 : forest > 0.34 ? 0.4 : 0.16;
      if (cellHash(ix, iy) > gate) continue;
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
        scale: 0.7 + cellHash(ix + 3, iy + 7) * 1.15,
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
  const color = [runway.length, runway.width, runway.heading];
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

function scaleColor(color, scale) {
  return [color[0] * scale, color[1] * scale, color[2] * scale];
}

function addSmoothCone(verts, tip, radius, height, sides, color) {
  const baseY = tip.y - height;
  const dark = scaleColor(color, 0.62);
  for (let i = 0; i < sides; i += 1) {
    const a0 = (i / sides) * Math.PI * 2;
    const a1 = ((i + 1) / sides) * Math.PI * 2;
    const c0 = Math.cos(a0);
    const s0 = Math.sin(a0);
    const c1 = Math.cos(a1);
    const s1 = Math.sin(a1);
    const b0 = { x: tip.x + c0 * radius, y: baseY, z: tip.z + s0 * radius };
    const b1 = { x: tip.x + c1 * radius, y: baseY, z: tip.z + s1 * radius };
    const n0 = { x: c0 * height, y: radius, z: s0 * height };
    const n1 = { x: c1 * height, y: radius, z: s1 * height };
    const tipN = { x: (c0 + c1) * height, y: radius * 1.4, z: (s0 + s1) * height };
    pushVertex(verts, tip, tipN, color);
    pushVertex(verts, b0, n0, dark);
    pushVertex(verts, b1, n1, dark);
  }
}

function addCrown(verts, center, rx, ry, rz, color, lats = 4, lons = 6) {
  const rows = [];
  for (let i = 0; i <= lats; i += 1) {
    const phi = (i / lats) * Math.PI;
    const sy = Math.cos(phi);
    const sr = Math.sin(phi);
    const row = [];
    for (let j = 0; j <= lons; j += 1) {
      const theta = (j / lons) * Math.PI * 2;
      const nx = Math.cos(theta) * sr;
      const nz = Math.sin(theta) * sr;
      const shade = 0.62 + 0.38 * (sy * 0.5 + 0.5);
      row.push({
        p: {
          x: center.x + nx * rx,
          y: center.y + sy * ry,
          z: center.z + nz * rz,
        },
        n: { x: nx / rx, y: sy / ry, z: nz / rz },
        color: scaleColor(color, shade),
      });
    }
    rows.push(row);
  }
  for (let i = 0; i < lats; i += 1) {
    for (let j = 0; j < lons; j += 1) {
      const a = rows[i][j];
      const b = rows[i][j + 1];
      const c = rows[i + 1][j + 1];
      const d = rows[i + 1][j];
      pushVertex(verts, a.p, a.n, a.color);
      pushVertex(verts, b.p, b.n, b.color);
      pushVertex(verts, c.p, c.n, c.color);
      pushVertex(verts, a.p, a.n, a.color);
      pushVertex(verts, c.p, c.n, c.color);
      pushVertex(verts, d.p, d.n, d.color);
    }
  }
}

function addDisc(verts, center, radius, color) {
  const normal = { x: 0, y: 1, z: 0 };
  const sides = 8;
  for (let i = 0; i < sides; i += 1) {
    const a0 = (i / sides) * Math.PI * 2;
    const a1 = ((i + 1) / sides) * Math.PI * 2;
    pushVertex(verts, center, normal, color);
    pushVertex(verts, {
      x: center.x + Math.cos(a0) * radius,
      y: center.y,
      z: center.z + Math.sin(a0) * radius,
    }, normal, scaleColor(color, 0.35));
    pushVertex(verts, {
      x: center.x + Math.cos(a1) * radius,
      y: center.y,
      z: center.z + Math.sin(a1) * radius,
    }, normal, scaleColor(color, 0.35));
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

function addTree(verts, origin, site, dist = 0) {
  const base = nedToRender({ x: site.x, y: site.y, z: -(site.ground + 0.02) }, origin);
  const scale = 1.15 + site.scale * 0.72;
  const trunk = [0.36, 0.24, 0.14];
  const lean = (site.tint - 0.5) * 1.1;
  const pine = site.ground > 70 || site.tint > 0.9;
  if (dist > 1200) {
    const trunkH = 1.4 * scale;
    addMast(verts, base, trunkH, 0.14 * scale, 0.05 * scale, 4, trunk);
    const leaf = pine ? [0.1, 0.32, 0.14] : [0.17, 0.42, 0.16];
    addCrown(verts, {
      x: base.x,
      y: base.y + trunkH + (pine ? 2.4 : 1.35) * scale,
      z: base.z,
    }, (pine ? 1.7 : 2.5) * scale, (pine ? 2.8 : 1.45) * scale, (pine ? 1.7 : 2.2) * scale, leaf, 3, 5);
    return;
  }
  addDisc(verts, { x: base.x, y: base.y + 0.08, z: base.z }, (pine ? 2.4 : 3.1) * scale, [0.05, 0.07, 0.04]);
  if (pine) {
    const trunkH = 2.2 * scale;
    addMast(verts, base, trunkH, 0.18 * scale, 0.07 * scale, 6, trunk);
    const leaf = [0.08, 0.28, 0.13];
    const upper = [0.16, 0.40, 0.17];
    addSmoothCone(verts, {
      x: base.x, y: base.y + trunkH + 3.4 * scale, z: base.z,
    }, 2.15 * scale, 4.0 * scale, 9, leaf);
    addSmoothCone(verts, {
      x: base.x + lean * 0.15, y: base.y + trunkH + 5.6 * scale, z: base.z,
    }, 1.45 * scale, 3.2 * scale, 8, upper);
    addSmoothCone(verts, {
      x: base.x, y: base.y + trunkH + 7.4 * scale, z: base.z,
    }, 0.72 * scale, 2.2 * scale, 7, upper);
    return;
  }
  const poplar = site.tint > 0.22 && site.tint < 0.38;
  const trunkH = (poplar ? 3.1 : 1.7) * scale;
  addMast(verts, base, trunkH, 0.26 * scale, 0.1 * scale, 7, trunk);
  const leaf = site.tint > 0.5 ? [0.22, 0.48, 0.16] : [0.14, 0.38, 0.13];
  const crown = {
    x: base.x + lean * 0.45,
    y: base.y + trunkH + (poplar ? 2.2 : 1.55) * scale,
    z: base.z + lean * 0.25,
  };
  if (poplar) {
    addCrown(verts, crown, 0.9 * scale, 2.6 * scale, 0.9 * scale, leaf);
    addCrown(verts, {
      x: crown.x,
      y: crown.y + 1.8 * scale,
      z: crown.z,
    }, 0.55 * scale, 1.5 * scale, 0.55 * scale, scaleColor(leaf, 1.08));
    return;
  }
  addCrown(verts, crown, 3.3 * scale, 1.85 * scale, 2.9 * scale, leaf);
  addCrown(verts, {
    x: crown.x + 1.15 * scale,
    y: crown.y + 0.7 * scale,
    z: crown.z - 0.7 * scale,
  }, 2.0 * scale, 1.45 * scale, 1.8 * scale, scaleColor(leaf, 1.1));
  addCrown(verts, {
    x: crown.x - 0.8 * scale,
    y: crown.y + 0.35 * scale,
    z: crown.z + 0.85 * scale,
  }, 1.6 * scale, 1.2 * scale, 1.45 * scale, scaleColor(leaf, 0.86));
}

export function buildTrees(world, center, origin, half = 1800, step = 96) {
  const verts = [];
  const sites = treeSites(world, center, half, step);
  for (const site of sites) {
    addTree(verts, origin, site, Math.hypot(site.x - center.x, site.y - center.y));
  }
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
  const bands = 5;
  const sides = 7;
  const ring = (center, radius, angle) => ({
    x: center.x + (u.x * Math.cos(angle) + v.x * Math.sin(angle)) * radius,
    y: center.y + (u.y * Math.cos(angle) + v.y * Math.sin(angle)) * radius,
    z: center.z + (u.z * Math.cos(angle) + v.z * Math.sin(angle)) * radius,
  });
  const at = (t) => ({
    x: mouth.x + axis.x * length * t,
    y: mouth.y + axis.y * length * t - t * t * 0.35,
    z: mouth.z + axis.z * length * t,
  });
  for (let band = 0; band < bands; band += 1) {
    const t0 = band / bands;
    const t1 = (band + 1) / bands;
    const c0 = at(t0);
    const c1 = at(t1);
    const r0 = 0.38 * (1 - t0 * 0.72);
    const r1 = 0.38 * (1 - t1 * 0.72);
    const color = band % 2 === 0 ? [0.92, 0.38, 0.1] : [0.93, 0.92, 0.88];
    for (let i = 0; i < sides; i += 1) {
      const a0 = (i / sides) * Math.PI * 2;
      const a1 = ((i + 1) / sides) * Math.PI * 2;
      addTriangle(verts, ring(c0, r0, a0), ring(c1, r1, a0), ring(c1, r1, a1), color);
      addTriangle(verts, ring(c0, r0, a0), ring(c1, r1, a1), ring(c0, r0, a1), color);
    }
  }
}

function addHangar(verts, runway, world, origin, spec) {
  const { dir, right } = runwayBasis(runway);
  const north = runway.threshold.x + dir.x * spec.along + right.x * spec.across;
  const east = runway.threshold.y + dir.y * spec.along + right.y * spec.across;
  const floor = world.height(north, east) + 0.08;
  const depth = spec.depth / 2;
  const width = spec.width / 2;
  const wall = spec.wall;
  const rise = spec.rise;
  const segs = 10;
  const p = (da, dc, up) => fieldPoint(runway, spec.along + da, spec.across + dc, floor + up, origin);
  for (let i = 0; i < segs; i += 1) {
    const t0 = i / segs;
    const t1 = (i + 1) / segs;
    const c0 = -width + 2 * width * t0;
    const c1 = -width + 2 * width * t1;
    const h0 = wall + Math.sin(Math.PI * t0) * rise;
    const h1 = wall + Math.sin(Math.PI * t1) * rise;
    const shade = 0.72 + 0.28 * Math.sin(Math.PI * (t0 + t1) * 0.5);
    addQuad(verts, p(-depth, c0, h0), p(depth, c0, h0), p(depth, c1, h1), p(-depth, c1, h1), [
      spec.roofColor[0] * shade,
      spec.roofColor[1] * shade,
      spec.roofColor[2] * shade,
    ]);
  }
  addQuad(verts, p(-depth, -width, 0), p(depth, -width, 0), p(depth, -width, wall), p(-depth, -width, wall), spec.wallColor);
  addQuad(verts, p(depth, width, 0), p(-depth, width, 0), p(-depth, width, wall), p(depth, width, wall), spec.wallColor);
  for (const end of [-1, 1]) {
    const da = end * depth;
    const a = p(da, end > 0 ? -width : width, 0);
    const b = p(da, end > 0 ? width : -width, 0);
    const c = p(da, end > 0 ? width : -width, wall);
    const d = p(da, end > 0 ? -width : width, wall);
    addQuad(verts, a, b, c, d, spec.wallColor);
    for (let i = 0; i < segs; i += 1) {
      const t0 = i / segs;
      const t1 = (i + 1) / segs;
      const c0 = -width + 2 * width * t0;
      const c1 = -width + 2 * width * t1;
      const h0 = wall + Math.sin(Math.PI * t0) * rise;
      const h1 = wall + Math.sin(Math.PI * t1) * rise;
      if (end > 0) addTriangle(verts, p(da, 0, wall), p(da, c1, h1), p(da, c0, h0), spec.wallColor);
      else addTriangle(verts, p(da, 0, wall), p(da, c0, h0), p(da, c1, h1), spec.wallColor);
    }
  }
  const proud = spec.across > 0 ? -width - 0.08 : width + 0.08;
  addQuad(verts,
    p(-depth * 0.62, proud, 0.04),
    p(depth * 0.62, proud, 0.04),
    p(depth * 0.62, proud, wall * 0.82),
    p(-depth * 0.62, proud, wall * 0.82),
    spec.doorColor);
  const glass = [0.25, 0.38, 0.48];
  const outer = spec.across > 0 ? width + 0.05 : -width - 0.05;
  for (let i = 0; i < 4; i += 1) {
    const a0 = -depth * 0.5 + i * depth * 0.28;
    addQuad(verts,
      p(a0, outer, wall * 0.48),
      p(a0 + depth * 0.14, outer, wall * 0.48),
      p(a0 + depth * 0.14, outer, wall * 0.74),
      p(a0, outer, wall * 0.74),
      glass);
  }
}

function placeBox(verts, runway, floor, spec) {
  const p = (da, dc, up) => fieldPoint(runway, spec.along + da, spec.across + dc, floor + up, spec.origin);
  const dx = spec.depth / 2;
  const dy = spec.width / 2;
  const s00 = p(-dx, -dy, spec.base);
  const s01 = p(-dx, dy, spec.base);
  const s10 = p(dx, -dy, spec.base);
  const s11 = p(dx, dy, spec.base);
  const e00 = p(-dx, -dy, spec.top);
  const e01 = p(-dx, dy, spec.top);
  const e10 = p(dx, -dy, spec.top);
  const e11 = p(dx, dy, spec.top);
  const color = spec.color;
  addQuad(verts, s00, s10, e10, e00, color);
  addQuad(verts, s11, s01, e01, e11, color);
  addQuad(verts, s01, s00, e00, e01, color);
  addQuad(verts, s10, s11, e11, e10, color);
  addQuad(verts, e00, e10, e11, e01, spec.roof || color);
}

function addTower(verts, runway, world, origin, spec) {
  const { dir, right } = runwayBasis(runway);
  const north = runway.threshold.x + dir.x * spec.along + right.x * spec.across;
  const east = runway.threshold.y + dir.y * spec.along + right.y * spec.across;
  const floor = world.height(north, east) + 0.08;
  const concrete = [0.72, 0.7, 0.66];
  const glass = [0.28, 0.42, 0.52];
  const roof = [0.32, 0.34, 0.36];
  placeBox(verts, runway, floor, {
    along: spec.along, across: spec.across, origin, depth: 3.2, width: 3.2, base: 0, top: 8.2, color: concrete, roof: concrete,
  });
  placeBox(verts, runway, floor, {
    along: spec.along, across: spec.across, origin, depth: 3.8, width: 3.8, base: 8.2, top: 10.6, color: glass, roof: glass,
  });
  placeBox(verts, runway, floor, {
    along: spec.along, across: spec.across, origin, depth: 4.6, width: 4.6, base: 10.6, top: 11.15, color: roof, roof: roof,
  });
  const base = fieldPoint(runway, spec.along, spec.across, floor + 11.15, origin);
  addMast(verts, base, 2.4, 0.06, 0.03, 5, [0.75, 0.76, 0.78]);
}

function addTuft(verts, base, yaw, height, color) {
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  const w = 0.18 + height * 0.2;
  const tip = { x: base.x + c * 0.06, y: base.y + height, z: base.z + s * 0.06 };
  const a = { x: base.x - s * w, y: base.y, z: base.z + c * w };
  const b = { x: base.x + s * w, y: base.y, z: base.z - c * w };
  const a2 = { x: base.x - c * w, y: base.y, z: base.z - s * w };
  const b2 = { x: base.x + c * w, y: base.y, z: base.z + s * w };
  addTriangle(verts, a, b, tip, color);
  addTriangle(verts, a2, b2, tip, scaleColor(color, 0.82));
}

function addGrass(verts, runway, world, origin) {
  const half = runway.width / 2;
  const ground = world.height(runway.threshold.x, runway.threshold.y);
  for (let i = 0; i < 36; i += 1) {
    const h = cellHash(i * 5 + Math.round(runway.heading), Math.round(runway.threshold.x / 10));
    const along = -16 + h * (runway.length + 24);
    const side = (i % 2 === 0 ? 1 : -1) * (half + 18 + cellHash(i, 11) * 16);
    const p = fieldPoint(runway, along, side, ground + 0.04, origin);
    const tall = 0.28 + cellHash(i, 6) * 0.55;
    addTuft(verts, p, cellHash(i, 8) * Math.PI, tall, [0.16, 0.34 + 0.12 * h, 0.11]);
  }
}

// Shoulders, a ramp, a hangar, and a windsock, so a runway start is a field.
export function buildField(world, origin) {
  const verts = [];
  const gravel = [0.58, 0.52, 0.4];
  const apron = [0.34, 0.34, 0.35];
  const mow = [0.30, 0.46, 0.2];
  const wall = [0.78, 0.73, 0.64];
  const roof = [0.55, 0.38, 0.28];
  const door = [0.16, 0.2, 0.24];
  for (const airport of world.airports ?? []) {
    for (const runway of airport.runways ?? []) {
      const half = runway.width / 2;
      const side = half + 26;
      addStrip(verts, runway, world, origin, -40, runway.length + 40, -(half + 36), -(half + 14), 0.02, mow);
      addStrip(verts, runway, world, origin, -40, runway.length + 40, half + 14, half + 36, 0.02, mow);
      addStrip(verts, runway, world, origin, -30, runway.length + 30, -(half + 14), -(half - 0.5), 0.035, gravel);
      addStrip(verts, runway, world, origin, -30, runway.length + 30, half - 0.5, half + 14, 0.035, gravel);
      addStrip(verts, runway, world, origin, 130, 280, half + 0.2, side + 16, 0.05, apron);
      addStrip(verts, runway, world, origin, 186, 214, half - 0.4, side, 0.06, apron);
      addHangar(verts, runway, world, origin, {
        along: 205,
        across: side,
        depth: 24,
        width: 16,
        wall: 4.4,
        rise: 4.4,
        wallColor: wall,
        roofColor: roof,
        doorColor: door,
      });
      addBuilding(verts, runway, world, origin, {
        along: 292,
        across: side + 1,
        depth: 11,
        width: 8,
        wall: 3.4,
        peak: 5.0,
        wallColor: [0.76, 0.78, 0.8],
        roofColor: [0.38, 0.4, 0.43],
        doorColor: door,
      });
      addTower(verts, runway, world, origin, { along: 118, across: side + 4 });
      addWindsock(verts, runway, world, origin);
      addGrass(verts, runway, world, origin);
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
    pushVertex(verts, position, normal, [panels[i + 6], panels[i + 7], panels[i + 8]], [panels[i + 9], panels[i + 10]]);
  }
  return { vertices: new Float32Array(verts), count: verts.length / 11 };
}

export function buildShadow(state, world, origin) {
  const ground = world.height(state.position.x, state.position.y);
  const altitude = -state.position.z;
  const height = Math.max(0, altitude - ground);
  const fade = Math.max(0, 0.48 - height * 0.0032);
  const lift = ground + 0.2;
  const craft = nedToRender(state.position, origin);
  const floor = nedToRender({ x: state.position.x, y: state.position.y, z: -lift }, origin);
  const drop = Math.max(0, craft.y - floor.y);
  const t = drop / Math.max(0.2, SUN_DIR.y);
  const cx = craft.x - SUN_DIR.x * t;
  const cz = craft.z - SUN_DIR.z * t;
  const nose = nedDirectionToRender(bodyToNed(state.attitude, { x: 1, y: 0, z: 0 }));
  const right = nedDirectionToRender(bodyToNed(state.attitude, { x: 0, y: 1, z: 0 }));
  const nlen = Math.hypot(nose.x, nose.z) || 1;
  const rlen = Math.hypot(right.x, right.z) || 1;
  const ax = nose.x / nlen;
  const az = nose.z / nlen;
  const bx = right.x / rlen;
  const bz = right.z / rlen;
  const long = 5.2 + Math.min(4, height * 0.03);
  const wide = 3.4 + Math.min(2.5, height * 0.02);
  const normal = { x: 0, y: 1, z: 0 };
  const center = { x: cx, y: floor.y, z: cz };
  const sides = 12;
  const verts = [];
  for (let i = 0; i < sides; i += 1) {
    const a0 = (i / sides) * Math.PI * 2;
    const a1 = ((i + 1) / sides) * Math.PI * 2;
    const ring = (angle) => ({
      x: cx + ax * Math.cos(angle) * long + bx * Math.sin(angle) * wide,
      y: floor.y,
      z: cz + az * Math.cos(angle) * long + bz * Math.sin(angle) * wide,
    });
    pushVertex(verts, center, normal, [fade, fade, fade]);
    pushVertex(verts, ring(a0), normal, [0, 0, 0]);
    pushVertex(verts, ring(a1), normal, [0, 0, 0]);
  }
  return { vertices: new Float32Array(verts), count: verts.length / 11 };
}

export const VERTEX_STRIDE = 11;
