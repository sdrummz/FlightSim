import { complex } from '../aircraft/complex.js';
import { fighter } from '../aircraft/fighter.js';
import { jet } from '../aircraft/jet.js';
import { trainer } from '../aircraft/trainer.js';
import { bodyToNed } from '../sim/frames.js';
import { cityLayout, cityToNed, insideCity } from '../world/city.js';
import { complexAirframePanels, fighterAirframePanels, jetAirframePanels, trainerAirframePanels } from './airframe.js';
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

// Snap every LOD onto one lattice so a fine step that divides the next
// step shares that grid. The edge can then morph onto the coarser surface.
function latticeBounds(center, half, step) {
  const startX = Math.floor((center.x - half) / step) * step;
  const startY = Math.floor((center.y - half) / step) * step;
  const endX = Math.ceil((center.x + half) / step) * step;
  const endY = Math.ceil((center.y + half) / step) * step;
  return {
    startX,
    startY,
    countX: Math.round((endX - startX) / step),
    countY: Math.round((endY - startY) / step),
  };
}

function coarseSampler(world, x0, y0, x1, y1, step) {
  const ix0 = Math.floor(x0 / step) - 1;
  const iy0 = Math.floor(y0 / step) - 1;
  const ix1 = Math.floor(x1 / step) + 2;
  const iy1 = Math.floor(y1 / step) + 2;
  const width = iy1 - iy0 + 1;
  const grid = new Float64Array((ix1 - ix0 + 1) * width);
  for (let ix = ix0; ix <= ix1; ix += 1) {
    for (let iy = iy0; iy <= iy1; iy += 1) {
      grid[(ix - ix0) * width + (iy - iy0)] = world.height(ix * step, iy * step);
    }
  }
  return (x, y) => {
    const gx = Math.floor(x / step);
    const gy = Math.floor(y / step);
    const tx = x / step - gx;
    const ty = y / step - gy;
    const at = (ix, iy) => grid[(ix - ix0) * width + (iy - iy0)];
    const h00 = at(gx, gy);
    const h10 = at(gx + 1, gy);
    const h01 = at(gx, gy + 1);
    const h11 = at(gx + 1, gy + 1);
    const south = h00 + (h10 - h00) * tx;
    const north = h01 + (h11 - h01) * tx;
    return south + (north - south) * ty;
  };
}

// `lod.morphStep` is the next mesh's spacing. uv.y stores how far this
// vertex must rise to meet that grid; the shader applies it as the camera
// distance enters the crossfade, so the block edge is not a crack.
export function buildTerrain(world, center, origin, half = 4200, step = 50, lod = {}) {
  const { startX, startY, countX, countY } = latticeBounds(center, half, step);
  const cols = countY + 1;
  const heights = new Float64Array((countX + 1) * cols);
  for (let i = 0; i <= countX; i += 1) {
    for (let j = 0; j <= countY; j += 1) {
      heights[i * cols + j] = world.height(startX + i * step, startY + j * step);
    }
  }
  const morphStep = lod.morphStep || 0;
  const fade0 = lod.fade0 ?? half + step;
  const margin = lod.margin ?? 0;
  const coarse = morphStep > 0
    ? coarseSampler(world, startX, startY, startX + countX * step, startY + countY * step, morphStep)
    : null;
  const sample = (i, j) => heights[
    Math.max(0, Math.min(countX, i)) * cols + Math.max(0, Math.min(countY, j))
  ];
  const vertices = new Float32Array((countX + 1) * cols * 11);
  const indices = new Uint32Array(countX * countY * 6);
  let v = 0;
  let n = 0;

  for (let i = 0; i <= countX; i += 1) {
    for (let j = 0; j <= countY; j += 1) {
      const x = startX + i * step;
      const y = startY + j * step;
      const height = heights[i * cols + j];
      const dNorth = i === 0 || i === countX
        ? (sample(i === 0 ? 1 : countX, j) - sample(i === 0 ? 0 : countX - 1, j)) / step
        : (sample(i + 1, j) - sample(i - 1, j)) / (2 * step);
      const dEast = j === 0 || j === countY
        ? (sample(i, j === 0 ? 1 : countY) - sample(i, j === 0 ? 0 : countY - 1)) / step
        : (sample(i, j + 1) - sample(i, j - 1)) / (2 * step);
      const slope = Math.hypot(dNorth, dEast);
      let nx = -dEast;
      let ny = 1;
      let nz = dNorth;
      const len = Math.hypot(nx, ny, nz) || 1;
      nx /= len;
      ny /= len;
      nz /= len;
      const position = nedToRender({ x, y, z: -height }, origin);
      const color = terrainColor(height, slope, x, y);
      let delta = 0;
      if (coarse) {
        const reach = Math.max(Math.abs(x - center.x), Math.abs(y - center.y));
        if (reach > fade0 - margin) delta = coarse(x, y) - height;
      }
      vertices[v] = position.x;
      vertices[v + 1] = position.y;
      vertices[v + 2] = position.z;
      vertices[v + 3] = nx;
      vertices[v + 4] = ny;
      vertices[v + 5] = nz;
      vertices[v + 6] = color[0];
      vertices[v + 7] = color[1];
      vertices[v + 8] = color[2];
      vertices[v + 9] = 0;
      vertices[v + 10] = delta;
      v += 11;
    }
  }

  for (let i = 0; i < countX; i += 1) {
    for (let j = 0; j < countY; j += 1) {
      const a = i * cols + j;
      const b = a + 1;
      const c = a + cols;
      const d = c + 1;
      indices[n] = a;
      indices[n + 1] = c;
      indices[n + 2] = b;
      indices[n + 3] = b;
      indices[n + 4] = c;
      indices[n + 5] = d;
      n += 6;
    }
  }

  return {
    vertices,
    indices,
    center: {
      x: startX + Math.floor(countX / 2) * step,
      y: startY + Math.floor(countY / 2) * step,
    },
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
      const side = runway.width / 2 + 78;
      if (along > -120 && along < runway.length + 120 && Math.abs(across) < side) return true;
    }
  }
  return false;
}

// Forest clumps plant a second tree in the cell. Open ground stays almost bare.
export function treeSites(world, center, half = 2400, step = 88) {
  const startX = Math.round(center.x / step) * step - half;
  const startY = Math.round(center.y / step) * step - half;
  const count = Math.round((half * 2) / step);
  const sites = [];
  for (let i = 0; i <= count; i += 1) {
    for (let j = 0; j <= count; j += 1) {
      const ix = Math.round((startX + i * step) / step);
      const iy = Math.round((startY + j * step) / step);
      const clump = cellHash(Math.round(ix / 5), Math.round(iy / 5) + 3);
      const spots = clump > 0.58 ? [[0, 0], [1, 0]] : [[0, 0]];
      for (const [ox, oy] of spots) {
        const packed = ox === 0;
        let gate = 0.035;
        if (clump > 0.62) gate = packed ? 0.92 : 0.7;
        else if (clump > 0.48) gate = packed ? 0.28 : 0;
        else if (clump > 0.36) gate = packed ? 0.1 : 0;
        if (gate <= 0 || cellHash(ix + ox * 29, iy + oy * 17) > gate) continue;
        const x = startX + i * step + (ox - 0.5) * step * 0.48
          + (cellHash(ix + 19 + ox, iy) - 0.5) * step * 0.22;
        const y = startY + j * step + (oy - 0.5) * step * 0.48
          + (cellHash(ix, iy + 19 + oy) - 0.5) * step * 0.22;
        const ground = world.height(x, y);
        if (ground < 2 || ground > 125 || onRunway(world, x, y)) continue;
        if (insideCity(world.city, x, y, 20)) continue;
        const dNorth = (world.height(x + 24, y) - world.height(x - 24, y)) / 48;
        const dEast = (world.height(x, y + 24) - world.height(x, y - 24)) / 48;
        if (Math.hypot(dNorth, dEast) > 0.34) continue;
        sites.push({
          x,
          y,
          ground,
          scale: 0.75 + cellHash(ix + ox + 3, iy + oy + 7) * 1.05,
          tint: cellHash(ix + ox * 5 + 5, iy + oy * 11),
        });
      }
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

function addCrown(verts, center, rx, ry, rz, color, lats = 4, lons = 6, wobble = 0) {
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
      const lump = wobble === 0
        ? 1
        : 0.78 + 0.22 * cellHash(i * 13 + j * 3 + wobble, j * 9 + i + wobble * 5);
      const shade = 0.62 + 0.38 * (sy * 0.5 + 0.5);
      row.push({
        p: {
          x: center.x + nx * rx * lump,
          y: center.y + sy * ry * (0.92 + 0.08 * lump),
          z: center.z + nz * rz * lump,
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

function addTree(verts, origin, site, dist = 0, lod = 'mid') {
  const base = nedToRender({ x: site.x, y: site.y, z: -(site.ground + 0.02) }, origin);
  const scale = 1.05 + site.scale * 0.7;
  const trunk = [0.34, 0.22, 0.13];
  const lean = (site.tint - 0.5) * 0.9;
  const pine = site.ground > 58 || site.tint > 0.88;
  const leaf = pine
    ? [0.08, 0.28, 0.13]
    : (site.tint > 0.55 ? [0.20, 0.46, 0.15] : [0.12, 0.36, 0.12]);
  const upper = scaleColor(leaf, pine ? 1.18 : 1.08);
  const seed = 3 + Math.round(site.tint * 80) + Math.round(site.scale * 20);
  if (lod === 'far') {
    const height = (pine ? 6.4 : 4.8) * scale;
    addSmoothCone(verts, {
      x: base.x,
      y: base.y + height,
      z: base.z,
    }, (pine ? 1.55 : 2.15) * scale, height, pine ? 5 : 6, leaf);
    return;
  }
  const trunkH = (pine ? 2.15 : 1.55) * scale;
  addMast(verts, base, trunkH, (lod === 'near' ? 0.2 : 0.14) * scale, 0.06 * scale, lod === 'near' ? 7 : 5, trunk);
  if (pine) {
    const sides = lod === 'near' ? 9 : 6;
    addSmoothCone(verts, {
      x: base.x, y: base.y + trunkH + 3.5 * scale, z: base.z,
    }, 2.05 * scale, 4.1 * scale, sides, leaf);
    addSmoothCone(verts, {
      x: base.x + lean * 0.12, y: base.y + trunkH + 5.7 * scale, z: base.z,
    }, 1.4 * scale, 3.15 * scale, Math.max(6, sides - 1), upper);
    addSmoothCone(verts, {
      x: base.x, y: base.y + trunkH + 7.5 * scale, z: base.z,
    }, 0.68 * scale, 2.15 * scale, Math.max(5, sides - 2), upper);
    return;
  }
  const crown = {
    x: base.x + lean * 0.35,
    y: base.y + trunkH + 1.65 * scale,
    z: base.z + lean * 0.2,
  };
  if (lod === 'near') {
    addCrown(verts, crown, 2.65 * scale, 1.6 * scale, 2.4 * scale, leaf, 5, 9, seed);
    addCrown(verts, {
      x: crown.x + 0.95 * scale,
      y: crown.y + 0.4 * scale,
      z: crown.z - 0.5 * scale,
    }, 1.55 * scale, 1.15 * scale, 1.4 * scale, upper, 4, 7, seed + 11);
    return;
  }
  addCrown(verts, crown, 2.45 * scale, 1.5 * scale, 2.2 * scale, leaf, 3, 7, seed);
}

export function buildTrees(world, center, origin, half = 2400, step = 88) {
  const verts = [];
  const sites = treeSites(world, center, half, step);
  for (const site of sites) site.dist = Math.hypot(site.x - center.x, site.y - center.y);
  sites.sort((a, b) => a.dist - b.dist);
  let soft = 0;
  for (const site of sites) {
    let lod = 'far';
    if (site.dist < 520 && soft < 100) {
      lod = 'near';
      soft += 1;
    } else if (site.dist < 1250) lod = 'mid';
    addTree(verts, origin, site, site.dist, lod);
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

// A closed gable roof: eaves past the walls, a skin so the edge is not a
// slit, and end triangles so the peak is not an open hole.
function addPitchedRoof(verts, p, depth, width, wall, peak, roofColor, wallColor) {
  const eave = 0.46;
  const skin = 0.16;
  const d0 = -depth - eave;
  const d1 = depth + eave;
  const w0 = -width - eave;
  const w1 = width + eave;
  const slope = (across0, up0, across1, up1, color, flip) => {
    const a = p(d0, across0, up0);
    const b = p(d1, across0, up0);
    const c = p(d1, across1, up1);
    const d = p(d0, across1, up1);
    if (flip) addQuad(verts, a, d, c, b, color);
    else addQuad(verts, a, b, c, d, color);
  };
  slope(w0, wall, 0, peak, roofColor, false);
  slope(w0, wall - skin, 0, peak - skin, roofColor, true);
  slope(0, peak, w1, wall, roofColor, false);
  slope(0, peak - skin, w1, wall - skin, roofColor, true);
  addQuad(verts, p(d0, w0, wall), p(d1, w0, wall), p(d1, w0, wall - skin), p(d0, w0, wall - skin), roofColor);
  addQuad(verts, p(d1, w1, wall), p(d0, w1, wall), p(d0, w1, wall - skin), p(d1, w1, wall - skin), roofColor);
  const rake = (da, across0, up0, across1, up1) => {
    addQuad(verts,
      p(da, across0, up0),
      p(da, across1, up1),
      p(da, across1, up1 - skin),
      p(da, across0, up0 - skin),
      roofColor);
  };
  rake(d0, w0, wall, 0, peak);
  rake(d0, 0, peak, w1, wall);
  rake(d1, w1, wall, 0, peak);
  rake(d1, 0, peak, w0, wall);
  for (const da of [-depth, depth]) {
    addTriangle(verts, p(da, -width, wall - 0.05), p(da, width, wall - 0.05), p(da, 0, peak + 0.04), wallColor);
  }
  addQuad(verts,
    p(d0, -0.24, peak + 0.06),
    p(d1, -0.24, peak + 0.06),
    p(d1, 0.24, peak + 0.06),
    p(d0, 0.24, peak + 0.06),
    roofColor);
  addQuad(verts,
    p(d0, 0.24, peak - skin),
    p(d1, 0.24, peak - skin),
    p(d1, -0.24, peak - skin),
    p(d0, -0.24, peak - skin),
    roofColor);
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
  const wallColor = spec.wallColor;
  const roofColor = spec.roofColor;
  addQuad(verts, s00, s10, e10, e00, wallColor);
  addQuad(verts, s11, s01, e01, e11, wallColor);
  addQuad(verts, s01, s00, e00, e01, wallColor);
  addQuad(verts, s10, s11, e11, e10, wallColor);
  addPitchedRoof(verts, p, depth, width, wall, peak, roofColor, wallColor);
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
  const segs = 14;
  const skin = 0.18;
  const overhang = 0.32;
  const p = (da, dc, up) => fieldPoint(runway, spec.along + da, spec.across + dc, floor + up, origin);
  const arch = [];
  for (let i = 0; i <= segs; i += 1) {
    const t = i / segs;
    arch.push({
      c: -width + 2 * width * t,
      h: wall + Math.sin(Math.PI * t) * rise,
    });
  }
  for (let i = 0; i < segs; i += 1) {
    const a = arch[i];
    const b = arch[i + 1];
    const shade = 0.72 + 0.28 * Math.sin(Math.PI * (i + 0.5) / segs);
    const tint = [
      spec.roofColor[0] * shade,
      spec.roofColor[1] * shade,
      spec.roofColor[2] * shade,
    ];
    const span0 = -depth - overhang;
    const span1 = depth + overhang;
    addQuad(verts, p(span0, a.c, a.h + skin), p(span1, a.c, a.h + skin), p(span1, b.c, b.h + skin), p(span0, b.c, b.h + skin), tint);
    addQuad(verts, p(span0, b.c, b.h), p(span1, b.c, b.h), p(span1, a.c, a.h), p(span0, a.c, a.h), tint);
    addQuad(verts, p(span0, a.c, a.h + skin), p(span0, a.c, a.h), p(span1, a.c, a.h), p(span1, a.c, a.h + skin), tint);
  }
  const last = arch[arch.length - 1];
  addQuad(verts,
    p(-depth - overhang, last.c, last.h + skin),
    p(-depth - overhang, last.c, last.h),
    p(depth + overhang, last.c, last.h),
    p(depth + overhang, last.c, last.h + skin),
    spec.roofColor);
  for (const da of [-depth - overhang, depth + overhang]) {
    for (let i = 0; i < segs; i += 1) {
      const a = arch[i];
      const b = arch[i + 1];
      addQuad(verts,
        p(da, a.c, a.h),
        p(da, b.c, b.h),
        p(da, b.c, b.h + skin),
        p(da, a.c, a.h + skin),
        spec.roofColor);
    }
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
      const left = arch[i];
      const right = arch[i + 1];
      const h0 = left.h + 0.04;
      const h1 = right.h + 0.04;
      if (end > 0) addTriangle(verts, p(da, 0, wall - 0.02), p(da, right.c, h1), p(da, left.c, h0), spec.wallColor);
      else addTriangle(verts, p(da, 0, wall - 0.02), p(da, left.c, h0), p(da, right.c, h1), spec.wallColor);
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
  addQuad(verts, s00, s01, s11, s10, spec.floor || spec.roof || color);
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
    along: spec.along, across: spec.across, origin, depth: 3.2, width: 3.2, base: 0, top: 8.36, color: concrete, roof: concrete,
  });
  placeBox(verts, runway, floor, {
    along: spec.along, across: spec.across, origin, depth: 3.8, width: 3.8, base: 8.16, top: 10.72, color: glass, roof: glass, floor: glass,
  });
  placeBox(verts, runway, floor, {
    along: spec.along, across: spec.across, origin, depth: 4.6, width: 4.6, base: 10.52, top: 11.22, color: roof, roof: roof, floor: roof,
  });
  const base = fieldPoint(runway, spec.along, spec.across, floor + 11.22, origin);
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

function levelPoint(north, east, altitude, origin) {
  return nedToRender({ x: north, y: east, z: -altitude }, origin);
}

function addOrientedQuad(verts, points, color, outward) {
  let normal = faceNormal(points[0].p, points[1].p, points[2].p);
  let order = [0, 1, 2, 0, 2, 3];
  if (outward && normal.x * outward.x + normal.y * outward.y + normal.z * outward.z < 0) {
    normal = { x: -normal.x, y: -normal.y, z: -normal.z };
    order = [0, 2, 1, 0, 3, 2];
  }
  for (const index of order) pushVertex(verts, points[index].p, normal, color, points[index].uv);
}

function addLevelQuad(verts, origin, nedCorners, altitude, color, uvFor) {
  const points = nedCorners.map(([north, east], index) => ({
    p: levelPoint(north, east, altitude, origin),
    uv: uvFor(index),
  }));
  addOrientedQuad(verts, points, color, { x: 0, y: 1, z: 0 });
}

function addCityBox(verts, origin, city, box, ground, wallColor, roofColor) {
  const x0 = box.lx;
  const x1 = box.lx + box.w;
  const y0 = box.ly;
  const y1 = box.ly + box.d;
  const corner = (lx, ly) => cityToNed(city, lx, ly);
  const c00 = corner(x0, y0);
  const c10 = corner(x1, y0);
  const c11 = corner(x1, y1);
  const c01 = corner(x0, y1);
  const at = (ned, up) => levelPoint(ned.x, ned.y, ground + up, origin);
  const mid = at(cityToNed(city, x0 + box.w / 2, y0 + box.d / 2), box.h / 2);
  const uv = (along) => [1 + along * 0.49, 0];
  const wall = (a, b, c, d) => {
    const center = {
      x: (a.x + b.x + c.x) / 4,
      y: (a.y + b.y + c.y) / 4,
      z: (a.z + b.z + c.z) / 4,
    };
    addOrientedQuad(verts, [
      { p: a, uv: uv(0) },
      { p: b, uv: uv(1) },
      { p: c, uv: uv(1) },
      { p: d, uv: uv(0) },
    ], wallColor, {
      x: center.x - mid.x,
      y: center.y - mid.y,
      z: center.z - mid.z,
    });
  };
  wall(at(c00, 0), at(c10, 0), at(c10, box.h), at(c00, box.h));
  wall(at(c10, 0), at(c11, 0), at(c11, box.h), at(c10, box.h));
  wall(at(c11, 0), at(c01, 0), at(c01, box.h), at(c11, box.h));
  wall(at(c01, 0), at(c00, 0), at(c00, box.h), at(c01, box.h));
  addOrientedQuad(verts, [
    { p: at(c00, box.h), uv: [2, 0] },
    { p: at(c10, box.h), uv: [2, 0] },
    { p: at(c11, box.h), uv: [2, 0] },
    { p: at(c01, box.h), uv: [2, 0] },
  ], roofColor, { x: 0, y: 1, z: 0 });
}

export function buildCity(world, origin) {
  const city = world.city;
  const verts = [];
  if (!city) {
    const hidden = { x: 0, y: -10000, z: 0 };
    addTriangle(verts, hidden, hidden, hidden, [0, 0, 0]);
    return { vertices: new Float32Array(verts) };
  }
  const layout = cityLayout(city);
  const groundAt = (lx, ly) => {
    const ned = cityToNed(city, lx, ly);
    return world.height(ned.x, ned.y);
  };
  for (const road of layout.roads) {
    const ground = groundAt(road.lx + road.w / 2, road.ly + road.d / 2) + (road.across ? 0.42 : 0.35);
    const corners = [
      cityToNed(city, road.lx, road.ly),
      cityToNed(city, road.lx + road.w, road.ly),
      cityToNed(city, road.lx + road.w, road.ly + road.d),
      cityToNed(city, road.lx, road.ly + road.d),
    ];
    const along = road.across ? road.d : road.w;
    addLevelQuad(
      verts,
      origin,
      corners.map((corner) => [corner.x, corner.y]),
      ground,
      [0.16, 0.16, 0.17],
      (index) => {
        const across = index === 1 || index === 2 ? 0.49 : 0.0;
        const distance = index === 2 || index === 3 ? along : 0;
        return [across, distance];
      },
    );
  }
  for (const park of layout.parks) {
    const ground = groundAt(park.lx + park.w / 2, park.ly + park.d / 2) + 0.2;
    const corners = [
      cityToNed(city, park.lx, park.ly),
      cityToNed(city, park.lx + park.w, park.ly),
      cityToNed(city, park.lx + park.w, park.ly + park.d),
      cityToNed(city, park.lx, park.ly + park.d),
    ];
    addLevelQuad(
      verts,
      origin,
      corners.map((corner) => [corner.x, corner.y]),
      ground,
      [0.22, 0.40, 0.18],
      () => [4, 0],
    );
  }
  for (const building of layout.buildings) {
    const ground = groundAt(building.lx + building.w / 2, building.ly + building.d / 2);
    const podium = building.crown ? building.h * 0.72 : building.h;
    addCityBox(verts, origin, city, { ...building, h: podium }, ground, building.wall, building.roof);
    if (building.crown) {
      const insetX = building.w * 0.18;
      const insetY = building.d * 0.18;
      addCityBox(verts, origin, city, {
        lx: building.lx + insetX,
        ly: building.ly + insetY,
        w: building.w - insetX * 2,
        d: building.d - insetY * 2,
        h: building.h - podium,
      }, ground + podium, building.wall, building.roof);
    }
  }
  return { vertices: new Float32Array(verts) };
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
      const overrun = [0.52, 0.51, 0.48];
      addStrip(verts, runway, world, origin, -36, -1, -half, half, 0.045, overrun);
      addStrip(verts, runway, world, origin, runway.length + 1, runway.length + 42, -half, half, 0.045, overrun);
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

function fighterPanels(steps = 0, view = 'chase', options = {}) {
  return fighterAirframePanels(steps, view, { ...options, aircraft: fighter });
}

export function aircraftPanels(aircraft, steps = 0, view = 'chase', options = {}) {
  if (aircraft?.id === 'fighter') return fighterPanels(steps, view, options);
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
