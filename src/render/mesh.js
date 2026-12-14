import { bodyToNed } from '../sim/frames.js';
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

export function terrainColor(height, slope) {
  const t = Math.max(0, Math.min(1, (height - 4) / 36));
  let r = 0.27 + 0.28 * t;
  let g = 0.48 - 0.16 * t;
  let b = 0.22 + 0.04 * t;
  const steep = Math.max(0, Math.min(1, slope / 0.7));
  r = r * (1 - steep) + 0.40 * steep;
  g = g * (1 - steep) + 0.36 * steep;
  b = b * (1 - steep) + 0.31 * steep;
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
      pushVertex(verts, position, normal, terrainColor(height, slope));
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

export function trainerPanels(steps = 0, view = 'chase') {
  const verts = [];
  const cream = [0.90, 0.86, 0.74];
  const blue = [0.18, 0.38, 0.62];
  const dark = [0.16, 0.16, 0.18];
  const red = [0.62, 0.18, 0.16];
  box(verts, 0.15, 0, -0.62, 1.45, 11.0, 0.16, blue);
  box(verts, -3.15, 0, -0.15, 0.85, 3.4, 0.1, blue);
  box(verts, -3.05, 0, -0.85, 0.8, 0.1, 1.35, red);
  if (view === 'cockpit') return verts;
  box(verts, 0.1, 0, 0.05, 6.4, 1.05, 1.25, cream);
  box(verts, 2.7, 0, 0.0, 1.3, 0.72, 0.85, cream);
  box(verts, 1.35, 0, 0.85, 0.12, 0.12, 0.7, dark);
  box(verts, -0.55, -1.2, 0.9, 0.12, 0.12, 0.7, dark);
  box(verts, -0.55, 1.2, 0.9, 0.12, 0.12, 0.7, dark);
  box(verts, 1.35, 0, 1.22, 0.42, 0.16, 0.42, dark);
  box(verts, -0.55, -1.2, 1.22, 0.46, 0.18, 0.46, dark);
  box(verts, -0.55, 1.2, 1.22, 0.46, 0.18, 0.46, dark);

  const angle = (steps * 0.35) % (Math.PI * 2);
  const hub = { x: 3.45, y: 0, z: 0 };
  const radius = 0.95;
  for (let i = 0; i < 16; i += 1) {
    const a0 = angle + (i / 16) * Math.PI * 2;
    const a1 = angle + ((i + 1) / 16) * Math.PI * 2;
    addTriangle(
      verts,
      hub,
      { x: 3.45, y: Math.cos(a0) * radius, z: Math.sin(a0) * radius },
      { x: 3.45, y: Math.cos(a1) * radius, z: Math.sin(a1) * radius },
      [0.12, 0.12, 0.13],
    );
  }
  return verts;
}

function complexPanels(steps = 0, view = 'chase') {
  const verts = [];
  const white = [0.93, 0.94, 0.92];
  const green = [0.16, 0.42, 0.24];
  const dark = [0.12, 0.13, 0.12];
  box(verts, 0.2, 0, 0.1, 1.6, 11.2, 0.18, green);
  box(verts, -3.4, 0, 0.05, 0.9, 3.6, 0.1, green);
  box(verts, -3.3, 0, -0.7, 0.7, 0.1, 1.2, [0.2, 0.45, 0.28]);
  if (view === 'cockpit') return verts;
  box(verts, 0.15, 0, 0.2, 6.8, 1.15, 1.3, white);
  box(verts, 2.9, 0, 0.15, 1.4, 0.8, 0.9, white);
  box(verts, 1.7, 0, 0.95, 0.12, 0.12, 0.7, dark);
  box(verts, -0.45, -1.35, 0.95, 0.12, 0.12, 0.7, dark);
  box(verts, -0.45, 1.35, 0.95, 0.12, 0.12, 0.7, dark);
  const angle = (steps * 0.4) % (Math.PI * 2);
  const hub = { x: 3.7, y: 0, z: 0.1 };
  for (let i = 0; i < 12; i += 1) {
    const a0 = angle + (i / 12) * Math.PI * 2;
    const a1 = angle + ((i + 1) / 12) * Math.PI * 2;
    addTriangle(verts, hub, {
      x: 3.7, y: Math.cos(a0) * 0.85, z: 0.1 + Math.sin(a0) * 0.85,
    }, {
      x: 3.7, y: Math.cos(a1) * 0.85, z: 0.1 + Math.sin(a1) * 0.85,
    }, [0.1, 0.12, 0.1]);
  }
  return verts;
}

function jetPanels(view = 'chase') {
  const verts = [];
  const gray = [0.78, 0.8, 0.84];
  const wing = [0.42, 0.48, 0.56];
  const orange = [0.85, 0.42, 0.12];
  box(verts, -0.4, 0, 0.05, 2.4, 13.5, 0.16, wing);
  box(verts, -5.2, 0, -0.2, 1.3, 4.2, 0.12, wing);
  box(verts, -5.6, 0, -1.15, 1.1, 0.12, 1.5, orange);
  if (view === 'cockpit') return verts;
  box(verts, 0.4, 0, 0.15, 9.2, 1.35, 1.45, gray);
  box(verts, 4.3, 0, 0.05, 1.8, 0.9, 0.95, gray);
  box(verts, -4.6, -0.7, 0.15, 1.4, 0.55, 0.55, [0.55, 0.58, 0.62]);
  box(verts, -4.6, 0.7, 0.15, 1.4, 0.55, 0.55, [0.55, 0.58, 0.62]);
  box(verts, 3.1, 0, 1.05, 0.12, 0.12, 0.8, [0.15, 0.16, 0.18]);
  box(verts, -0.55, -1.55, 1.05, 0.12, 0.12, 0.8, [0.15, 0.16, 0.18]);
  box(verts, -0.55, 1.55, 1.05, 0.12, 0.12, 0.8, [0.15, 0.16, 0.18]);
  return verts;
}

export function aircraftPanels(aircraft, steps = 0, view = 'chase') {
  if (aircraft?.id === 'jet') return jetPanels(view);
  if (aircraft?.id === 'complex') return complexPanels(steps, view);
  return trainerPanels(steps, view);
}

export function buildAircraft(state, origin, steps = 0, view = 'chase') {
  const panels = aircraftPanels(state.aircraft, steps, view);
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
