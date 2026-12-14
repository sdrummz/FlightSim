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

export function terrainColor(height, slope, x = 0, y = 0) {
  if (height < 1.5) {
    const ripple = 0.5 + 0.5 * Math.sin(x * 0.003) * Math.cos(y * 0.004);
    return [0.15 + 0.04 * ripple, 0.46 + 0.05 * ripple, 0.70 + 0.05 * ripple];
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
      if (height < 1.5) {
        normal.x = 0;
        normal.y = 1;
        normal.z = 0;
      }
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
  const color = [0.18, 0.18, 0.2];
  const verts = [];
  const order = [0, 1, 2, 0, 2, 3];
  for (const index of order) {
    const point = points[index];
    pushVertex(verts, point, normal, color, [point.across, point.along]);
  }
  return { vertices: new Float32Array(verts), count: 6 };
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

function box(verts, cx, cy, cz, sx, sy, sz, color) {
  const x0 = cx - sx / 2;
  const x1 = cx + sx / 2;
  const y0 = cy - sy / 2;
  const y1 = cy + sy / 2;
  const z0 = cz - sz / 2;
  const z1 = cz + sz / 2;
  const p = (x, y, z) => ({ x, y, z });
  addQuad(verts, p(x1, y0, z0), p(x1, y1, z0), p(x1, y1, z1), p(x1, y0, z1), color);
  addQuad(verts, p(x0, y1, z0), p(x0, y0, z0), p(x0, y0, z1), p(x0, y1, z1), color);
  addQuad(verts, p(x0, y1, z0), p(x1, y1, z0), p(x1, y1, z1), p(x0, y1, z1), color);
  addQuad(verts, p(x1, y0, z0), p(x0, y0, z0), p(x0, y0, z1), p(x1, y0, z1), color);
  addQuad(verts, p(x0, y0, z0), p(x1, y0, z0), p(x1, y1, z0), p(x0, y1, z0), color);
  addQuad(verts, p(x0, y1, z1), p(x1, y1, z1), p(x1, y0, z1), p(x0, y0, z1), color);
}

function addTree(verts, origin, site) {
  const base = nedToRender({ x: site.x, y: site.y, z: -(site.ground + 0.04) }, origin);
  const scale = site.scale;
  const trunkH = 2.6 * scale;
  const trunk = [0.42, 0.28, 0.16];
  const leaf = site.tint > 0.55 ? [0.22, 0.50, 0.18] : [0.14, 0.38, 0.16];
  box(verts, base.x, base.y + trunkH / 2, base.z, 0.5 * scale, trunkH, 0.5 * scale, trunk);
  const lower = { x: base.x, y: base.y + trunkH + 2.8 * scale, z: base.z };
  const upper = { x: base.x, y: base.y + trunkH + 5.6 * scale, z: base.z };
  addCone(verts, lower, 2.5 * scale, 4.0 * scale, 6, leaf);
  addCone(verts, upper, 1.6 * scale, 3.2 * scale, 6, leaf);
}

export function buildTrees(world, center, origin, half = 1800, step = 70) {
  const verts = [];
  const sites = treeSites(world, center, half, step);
  for (const site of sites) addTree(verts, origin, site);
  return { vertices: new Float32Array(verts), count: sites.length };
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
