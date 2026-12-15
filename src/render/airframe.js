// Lofted airframes in body axes: x forward, y right, z down.
// Smooth vertex normals, so a fuselage reads as a tube and a wing as an airfoil.
// Cockpit view keeps the wing and the tail, and adds a centered windshield,
// a glare shield, and a nose closed by a firewall. The cabin tube stays out.

const CHORD = [0, 0.008, 0.03, 0.08, 0.16, 0.28, 0.44, 0.62, 0.78, 0.9, 1];

function clamp01(value) {
  return Math.max(0, Math.min(1, value));
}

function sub(a, b) {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
}

function cross(a, b) {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}

function norm(v) {
  const length = Math.hypot(v.x, v.y, v.z) || 1;
  return { x: v.x / length, y: v.y / length, z: v.z / length };
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function shade(color, scale) {
  return [color[0] * scale, color[1] * scale, color[2] * scale];
}

function push(list, position, normal, color, uv = [0, 0]) {
  const n = norm(normal);
  list.push(
    position.x, position.y, position.z,
    n.x, n.y, n.z,
    color[0], color[1], color[2],
    uv[0], uv[1],
  );
}

function tri(list, a, b, c, na, nb, nc, color, uv = [0, 0]) {
  push(list, a, na, color, uv);
  push(list, b, nb, color, uv);
  push(list, c, nc, color, uv);
}

function quad(list, a, b, c, d, na, nb, nc, nd, color, uva = [0, 0], uvb = null, uvc = null, uvd = null) {
  const ub = uvb || uva;
  const uc = uvc || uva;
  const ud = uvd || uva;
  push(list, a, na, color, uva);
  push(list, b, nb, color, ub);
  push(list, c, nc, color, uc);
  push(list, a, na, color, uva);
  push(list, c, nc, color, uc);
  push(list, d, nd, color, ud);
}

function nacaYt(s, thickness) {
  if (s <= 0 || s >= 0.999) return 0;
  const x = clamp01(s);
  const poly = 0.2969 * Math.sqrt(x) - 0.126 * x - 0.3516 * x * x + 0.2843 * x ** 3 - 0.1015 * x ** 4;
  return 5 * thickness * poly;
}

function nacaDeriv(s, thickness) {
  const x = Math.max(s, 0.0035);
  const dp = 0.14845 / Math.sqrt(x) - 0.126 - 0.7032 * x + 0.8529 * x * x - 0.406 * x ** 3;
  return 5 * thickness * dp;
}

function flapRadians(flaps) {
  if (flaps === 'landing') return 0.52;
  if (flaps === 'takeoff') return 0.2;
  return 0;
}

function rotateYZ(x, z, hingeX, hingeZ, radians) {
  const dx = x - hingeX;
  const dz = z - hingeZ;
  const c = Math.cos(radians);
  const s = Math.sin(radians);
  return {
    x: hingeX + dx * c + dz * s,
    z: hingeZ - dx * s + dz * c,
  };
}

function rotateNormalXZ(nx, nz, radians) {
  const c = Math.cos(radians);
  const s = Math.sin(radians);
  return { x: nx * c + nz * s, z: -nx * s + nz * c };
}

// A tapered wing. Sections run from rootY to tipY on the right, then mirror.
function addWing(list, spec) {
  const spans = 9;
  const upper = [];
  const lower = [];
  const slope = (spec.tipZ - spec.rootZ) / (spec.tipY - spec.rootY);
  const flap = spec.flapRad || 0;
  for (let i = 0; i < spans; i += 1) {
    const t = i / (spans - 1);
    const y = lerp(spec.rootY, spec.tipY, t);
    const xLe = lerp(spec.rootLe, spec.tipLe, t);
    const chord = lerp(spec.rootChord, spec.tipChord, t);
    const thick = lerp(spec.rootThick, spec.tipThick, t);
    const z = lerp(spec.rootZ, spec.tipZ, t);
    const hinge = 0.7;
    const hingeX = xLe - hinge * chord;
    const inboard = y < spec.tipY * 0.6;
    const upRow = [];
    const loRow = [];
    for (let j = 0; j < CHORD.length; j += 1) {
      const s = CHORD[j];
      const yt = nacaYt(s, thick);
      const dyt = nacaDeriv(s, thick);
      let ux = xLe - s * chord;
      let uz = z - yt;
      let lx = ux;
      let lz = z + yt * 0.92;
      let un = { x: dyt, y: slope * 0.9, z: -chord };
      let ln = { x: dyt, y: -slope * 0.9, z: chord };
      const deflect = flap !== 0 && inboard && s > hinge;
      if (deflect) {
        const up = rotateYZ(ux, uz, hingeX, z, flap);
        const lo = rotateYZ(lx, lz, hingeX, z, flap);
        ux = up.x;
        uz = up.z;
        lx = lo.x;
        lz = lo.z;
        const unr = rotateNormalXZ(un.x, un.z, flap);
        const lnr = rotateNormalXZ(ln.x, ln.z, flap);
        un = { x: unr.x, y: un.y, z: unr.z };
        ln = { x: lnr.x, y: ln.y, z: lnr.z };
      }
      let color = spec.color;
      if (s > 0.78 && !inboard) color = spec.aileron;
      else if (s > hinge && inboard) color = spec.flapColor;
      const uv = [5, t];
      upRow.push({ p: { x: ux, y, z: uz }, n: un, color, uv });
      loRow.push({ p: { x: lx, y, z: lz }, n: ln, color, uv });
    }
    upper.push(upRow);
    lower.push(loRow);
  }
  stampSurface(list, upper, 1);
  stampSurface(list, lower, 1);
  stampSurface(list, upper, -1);
  stampSurface(list, lower, -1);
  capTip(list, upper, lower, 1);
  capTip(list, upper, lower, -1);
}

function mapPoint(point, side) {
  if (side > 0) return point;
  return { x: point.x, y: -point.y, z: point.z };
}

function mapNormal(normal, side) {
  if (side > 0) return normal;
  return { x: normal.x, y: -normal.y, z: normal.z };
}

function stampSurface(list, grid, side) {
  for (let i = 0; i < grid.length - 1; i += 1) {
    for (let j = 0; j < grid[i].length - 1; j += 1) {
      const a = grid[i][j];
      const b = grid[i + 1][j];
      const c = grid[i + 1][j + 1];
      const d = grid[i][j + 1];
      quad(
        list,
        mapPoint(a.p, side), mapPoint(b.p, side), mapPoint(c.p, side), mapPoint(d.p, side),
        mapNormal(a.n, side), mapNormal(b.n, side), mapNormal(c.n, side), mapNormal(d.n, side),
        a.color,
        a.uv || [5, 0], b.uv || [5, 0], c.uv || [5, 0], d.uv || [5, 0],
      );
    }
  }
}

function capTip(list, upper, lower, side) {
  const up = upper[upper.length - 1];
  const lo = lower[lower.length - 1];
  for (let j = 0; j < up.length - 1; j += 1) {
    const outward = { x: 0, y: side, z: 0 };
    quad(
      list,
      mapPoint(up[j].p, side),
      mapPoint(up[j + 1].p, side),
      mapPoint(lo[j + 1].p, side),
      mapPoint(lo[j].p, side),
      outward, outward, outward, outward,
      up[j].color,
      up[j].uv || [5, 0],
      up[j + 1].uv || [5, 0],
      lo[j + 1].uv || [5, 0],
      lo[j].uv || [5, 0],
    );
  }
}

function addFuselage(list, stations, fallback, segments = 22, accent = null, caps = 'both') {
  const rings = stations.map((station, index) => {
    const next = stations[Math.min(stations.length - 1, index + 1)];
    const prev = stations[Math.max(0, index - 1)];
    const dx = (next.x - prev.x) || 1;
    const taper = -((next.ry - prev.ry) / dx) * 0.85;
    const pts = [];
    for (let i = 0; i < segments; i += 1) {
      const theta = (i / segments) * Math.PI * 2;
      const cos = Math.cos(theta);
      const sin = Math.sin(theta);
      let color = station.color || fallback;
      if (!station.color && cos > 0.25) color = shade(color, 0.9);
      if (!station.color && accent && station.ry > 0.24 && Math.abs(cos + 0.18) < 0.1) color = accent;
      pts.push({
        p: {
          x: station.x,
          y: sin * station.ry,
          z: station.cz + cos * station.rz,
        },
        n: {
          x: taper,
          y: sin / station.ry,
          z: cos / station.rz,
        },
        color,
        uv: [station.mat ?? 0, station.x],
      });
    }
    return pts;
  });
  for (let i = 0; i < rings.length - 1; i += 1) {
    for (let j = 0; j < segments; j += 1) {
      const a = rings[i][j];
      const b = rings[i][(j + 1) % segments];
      const c = rings[i + 1][(j + 1) % segments];
      const d = rings[i + 1][j];
      quad(list, a.p, d.p, c.p, b.p, a.n, d.n, c.n, b.n, a.color, a.uv, d.uv, c.uv, b.uv);
    }
  }
  if (caps === 'both' || caps === 'aft') capRing(list, rings[0], -1);
  if (caps === 'both' || caps === 'nose') capRing(list, rings[rings.length - 1], 1);
}

function capRing(list, ring, direction) {
  let cx = 0;
  let cy = 0;
  let cz = 0;
  for (const point of ring) {
    cx += point.p.x;
    cy += point.p.y;
    cz += point.p.z;
  }
  const center = { x: cx / ring.length, y: cy / ring.length, z: cz / ring.length };
  const normal = { x: direction, y: 0, z: 0 };
  for (let j = 0; j < ring.length; j += 1) {
    const a = ring[j];
    const b = ring[(j + 1) % ring.length];
    const uv = a.uv || [0, a.p.x];
    if (direction > 0) tri(list, center, a.p, b.p, normal, normal, normal, a.color, uv);
    else tri(list, center, b.p, a.p, normal, normal, normal, a.color, uv);
  }
}

// Upper shell only. Theta PI is the crown, where z is most negative.
function addCanopy(list, stations, color, segments = 8) {
  const theta0 = Math.PI * 0.62;
  const theta1 = Math.PI * 1.38;
  const rings = stations.map((station, index) => {
    const next = stations[Math.min(stations.length - 1, index + 1)];
    const prev = stations[Math.max(0, index - 1)];
    const taper = -((next.rz - prev.rz) / ((next.x - prev.x) || 1)) * 0.5;
    const pts = [];
    for (let i = 0; i <= segments; i += 1) {
      const theta = theta0 + ((theta1 - theta0) * i) / segments;
      pts.push({
        p: {
          x: station.x,
          y: Math.sin(theta) * station.ry,
          z: station.cz + Math.cos(theta) * station.rz,
        },
        n: {
          x: taper,
          y: Math.sin(theta) / station.ry,
          z: Math.cos(theta) / Math.max(0.05, station.rz),
        },
        uv: [1, station.x],
      });
    }
    return pts;
  });
  for (let i = 0; i < rings.length - 1; i += 1) {
    for (let j = 0; j < segments; j += 1) {
      const a = rings[i][j];
      const b = rings[i][j + 1];
      const c = rings[i + 1][j + 1];
      const d = rings[i + 1][j];
      quad(list, a.p, d.p, c.p, b.p, a.n, d.n, c.n, b.n, color, a.uv, d.uv, c.uv, b.uv);
    }
  }
}

function addFin(list, spec) {
  const spans = 6;
  const right = [];
  const left = [];
  for (let i = 0; i < spans; i += 1) {
    const t = i / (spans - 1);
    const z = lerp(spec.zRoot, spec.zTip, t);
    const xLe = lerp(spec.rootLe, spec.tipLe, t);
    const chord = lerp(spec.rootChord, spec.tipChord, t);
    const thick = lerp(spec.rootThick, spec.tipThick, t);
    const rightRow = [];
    const leftRow = [];
    for (let j = 0; j < CHORD.length; j += 1) {
      const s = CHORD[j];
      const yt = nacaYt(s, thick);
      const dyt = nacaDeriv(s, thick);
      const x = xLe - s * chord;
      const color = s > 0.68 ? spec.rudder : spec.color;
      const uv = [5, t];
      rightRow.push({
        p: { x, y: yt, z },
        n: { x: dyt, y: chord, z: 0 },
        color,
        uv,
      });
      leftRow.push({
        p: { x, y: -yt, z },
        n: { x: dyt, y: -chord, z: 0 },
        color,
        uv,
      });
    }
    right.push(rightRow);
    left.push(leftRow);
  }
  stampSurface(list, right, 1);
  stampSurface(list, left, 1);
}

function addCylinder(list, a, b, radius, sides, color, mat = 2) {
  const axis = norm(sub(b, a));
  const hint = Math.abs(axis.y) < 0.85 ? { x: 0, y: 1, z: 0 } : { x: 1, y: 0, z: 0 };
  const u = norm(cross(axis, hint));
  const v = cross(axis, u);
  const ring = (origin, index) => {
    const angle = (index / sides) * Math.PI * 2;
    const radial = {
      x: u.x * Math.cos(angle) + v.x * Math.sin(angle),
      y: u.y * Math.cos(angle) + v.y * Math.sin(angle),
      z: u.z * Math.cos(angle) + v.z * Math.sin(angle),
    };
    return {
      p: {
        x: origin.x + radial.x * radius,
        y: origin.y + radial.y * radius,
        z: origin.z + radial.z * radius,
      },
      n: radial,
    };
  };
  for (let i = 0; i < sides; i += 1) {
    const a0 = ring(a, i);
    const a1 = ring(a, i + 1);
    const b0 = ring(b, i);
    const b1 = ring(b, i + 1);
    const uv = [mat, 0];
    quad(list, a0.p, b0.p, b1.p, a1.p, a0.n, b0.n, b1.n, a1.n, color, uv);
    const capA = { x: -axis.x, y: -axis.y, z: -axis.z };
    tri(list, a, a1.p, a0.p, capA, capA, capA, color, uv);
    tri(list, b, b0.p, b1.p, axis, axis, axis, color, uv);
  }
}

function addWheel(list, center, radius, width) {
  const half = width / 2;
  const left = { x: center.x, y: center.y - half, z: center.z };
  const right = { x: center.x, y: center.y + half, z: center.z };
  addCylinder(list, left, right, radius, 14, [0.1, 0.1, 0.11], 3);
  addCylinder(
    list,
    { x: center.x, y: center.y - half - 0.012, z: center.z },
    { x: center.x, y: center.y + half + 0.012, z: center.z },
    radius * 0.42,
    10,
    [0.68, 0.7, 0.72],
    2,
  );
}

function addGear(list, aircraft, show) {
  if (!show) return;
  const gear = aircraft.gear;
  const belly = 0.48;
  const wheels = [
    { id: 'nose', point: gear.nose, radius: 0.18, width: 0.12 },
    { id: 'left', point: gear.left, radius: 0.23, width: 0.16 },
    { id: 'right', point: gear.right, radius: 0.23, width: 0.16 },
  ];
  const leg = [0.22, 0.23, 0.25];
  for (const wheel of wheels) {
    const center = {
      x: wheel.point.x,
      y: wheel.point.y,
      z: wheel.point.z - wheel.radius,
    };
    const top = {
      x: wheel.id === 'nose' ? wheel.point.x - 0.08 : wheel.point.x + 0.15,
      y: wheel.point.y * 0.35,
      z: belly,
    };
    addCylinder(list, top, center, wheel.id === 'nose' ? 0.035 : 0.045, 6, leg);
    addWheel(list, center, wheel.radius, wheel.width);
  }
}

function addBlade(list, hub, angle, length, rootChord, color, tip) {
  const cy = Math.cos(angle);
  const sy = Math.sin(angle);
  const ty = -sy;
  const tz = cy;
  const stations = 5;
  const samples = [0, 0.22, 0.5, 0.78, 1];
  const upper = [];
  const lower = [];
  for (let i = 0; i < stations; i += 1) {
    const t = i / (stations - 1);
    const radius = 0.12 + (length - 0.12) * t;
    const chord = rootChord * (1 - 0.55 * t);
    const twist = 0.28 * (1 - t) + 0.08;
    const upRow = [];
    const loRow = [];
    const paint = t > 0.86 ? tip : color;
    for (let j = 0; j < samples.length; j += 1) {
      const s = samples[j];
      const across = (s - 0.2) * chord;
      const thick = (0.008 + 0.016 * Math.sin(s * Math.PI)) * (1 - 0.4 * t);
      const xPitch = Math.sin(twist) * (0.38 - s) * chord;
      const ct = Math.cos(twist);
      const center = {
        x: hub.x + xPitch,
        y: hub.y + cy * radius + ty * across * ct,
        z: hub.z + sy * radius + tz * across * ct,
      };
      const n = norm({
        x: Math.cos(twist),
        y: ty * -Math.sin(twist),
        z: tz * -Math.sin(twist),
      });
      upRow.push({
        p: {
          x: center.x + n.x * thick,
          y: center.y + n.y * thick,
          z: center.z + n.z * thick,
        },
        n,
        color: paint,
        uv: [2, t],
      });
      loRow.push({
        p: {
          x: center.x - n.x * thick,
          y: center.y - n.y * thick,
          z: center.z - n.z * thick,
        },
        n: { x: -n.x, y: -n.y, z: -n.z },
        color: paint,
        uv: [2, t],
      });
    }
    upper.push(upRow);
    lower.push(loRow);
  }
  stampSurface(list, upper, 1);
  stampSurface(list, lower, 1);
}

function addProp(list, hub, blades, radius, chord, steps, rate) {
  const angle = (steps * rate) % (Math.PI * 2);
  const blade = [0.16, 0.17, 0.18];
  const tip = [0.86, 0.75, 0.22];
  for (let i = 0; i < blades; i += 1) {
    addBlade(list, hub, angle + (i / blades) * Math.PI * 2, radius, chord, blade, tip);
  }
  addCylinder(
    list,
    { x: hub.x - 0.06, y: hub.y, z: hub.z },
    { x: hub.x + 0.05, y: hub.y, z: hub.z },
    0.07,
    8,
    [0.2, 0.2, 0.22],
  );
}

function addSpinner(list, x0, x1, y, z, radius, color) {
  addFuselage(list, [
    { x: x0, ry: radius * 0.72, rz: radius * 0.72, cz: z },
    { x: lerp(x0, x1, 0.45), ry: radius, rz: radius, cz: z },
    { x: lerp(x0, x1, 0.78), ry: radius * 0.55, rz: radius * 0.55, cz: z },
    { x: x1, ry: 0.02, rz: 0.02, cz: z },
  ], color, 10);
}

function addStrut(list, a, b, color) {
  addCylinder(list, a, b, 0.03, 5, color, 2);
}

function addOrb(list, center, radius, color, mat) {
  const latN = 4;
  const lonN = 7;
  const rows = [];
  for (let i = 0; i <= latN; i += 1) {
    const phi = (i / latN) * Math.PI;
    const sy = Math.cos(phi);
    const sr = Math.sin(phi);
    const row = [];
    for (let j = 0; j <= lonN; j += 1) {
      const theta = (j / lonN) * Math.PI * 2;
      const n = { x: Math.cos(theta) * sr, y: Math.sin(theta) * sr, z: sy };
      row.push({
        p: {
          x: center.x + n.x * radius,
          y: center.y + n.y * radius,
          z: center.z + n.z * radius,
        },
        n,
      });
    }
    rows.push(row);
  }
  const uv = [mat, 0];
  for (let i = 0; i < latN; i += 1) {
    for (let j = 0; j < lonN; j += 1) {
      const a = rows[i][j];
      const b = rows[i][j + 1];
      const c = rows[i + 1][j + 1];
      const d = rows[i + 1][j];
      quad(list, a.p, b.p, c.p, d.p, a.n, b.n, c.n, d.n, color, uv);
    }
  }
}

function addOffsetFuselage(list, stations, fallback, segments, y) {
  const before = list.length;
  addFuselage(list, stations, fallback, segments);
  for (let i = before; i < list.length; i += 11) list[i + 1] += y;
}

const GLASS = [0.08, 0.15, 0.30];
const FRAME = [0.11, 0.12, 0.14];
const GLARE = [0.07, 0.072, 0.075];

function addDeck(list, a, b, c, d, color) {
  const up = { x: 0, y: 0, z: -1 };
  const down = { x: 0, y: 0, z: 1 };
  quad(list, a, b, c, d, up, up, up, up, color, [2, 0]);
  quad(list, a, d, c, b, down, down, down, down, color, [2, 0]);
}

function addRail(list, a, b, radius, color) {
  addCylinder(list, a, b, radius, 6, color, 2);
}

function addBox(list, min, max, color, mat = 0) {
  const x0 = Math.min(min.x, max.x);
  const x1 = Math.max(min.x, max.x);
  const y0 = Math.min(min.y, max.y);
  const y1 = Math.max(min.y, max.y);
  const zDown = Math.max(min.z, max.z);
  const zUp = Math.min(min.z, max.z);
  const uv = [mat, 0];
  const p = (x, y, z) => ({ x, y, z });
  const face = (a, b, c, d, n) => quad(list, a, b, c, d, n, n, n, n, color, uv);
  face(p(x1, y0, zDown), p(x1, y0, zUp), p(x1, y1, zUp), p(x1, y1, zDown), { x: 1, y: 0, z: 0 });
  face(p(x0, y1, zDown), p(x0, y1, zUp), p(x0, y0, zUp), p(x0, y0, zDown), { x: -1, y: 0, z: 0 });
  face(p(x0, y1, zDown), p(x1, y1, zDown), p(x1, y1, zUp), p(x0, y1, zUp), { x: 0, y: 1, z: 0 });
  face(p(x0, y0, zUp), p(x1, y0, zUp), p(x1, y0, zDown), p(x0, y0, zDown), { x: 0, y: -1, z: 0 });
  face(p(x0, y0, zUp), p(x0, y1, zUp), p(x1, y1, zUp), p(x1, y0, zUp), { x: 0, y: 0, z: -1 });
  face(p(x0, y1, zDown), p(x0, y0, zDown), p(x1, y0, zDown), p(x1, y1, zDown), { x: 0, y: 0, z: 1 });
}

// Gauges sit on the glare shield, below the forward view. The accent is the
// airplane's own color so the three cockpits do not share one panel.
function addCoaming(list, spec, accent) {
  addBox(
    list,
    { x: spec.x1 - 0.04, y: -spec.y * 0.92, z: spec.zGlare },
    { x: spec.x1 + 0.02, y: spec.y * 0.92, z: spec.zGlare - 0.045 },
    accent,
    2,
  );
  const count = spec.gauges;
  const span = spec.glareY * 1.7;
  const face = spec.face;
  for (let i = 0; i < count; i += 1) {
    const y = -span / 2 + (i + 0.5) * (span / count);
    const w = spec.gaugeW;
    addBox(
      list,
      { x: spec.x0 + 0.04, y: y - w, z: spec.zGlare + 0.012 },
      { x: spec.x0 + 0.04 + spec.gaugeD, y: y + w, z: spec.zGlare - 0.02 },
      face,
      0,
    );
  }
}

// Windshield framing sits forward of the pilot. Posts that sweep back to the
// seat fill the view, so every rail stays ahead of the eye.
function addScreen(list, spec) {
  const gy = spec.glareY;
  const rearL = { x: spec.x0, y: -gy, z: spec.zGlare };
  const rearR = { x: spec.x0, y: gy, z: spec.zGlare };
  const frontL = { x: spec.x1, y: -gy, z: spec.zGlare };
  const frontR = { x: spec.x1, y: gy, z: spec.zGlare };
  addDeck(list, rearL, rearR, frontR, frontL, GLARE);
  const postL = { x: spec.x1, y: -spec.y, z: spec.zSill };
  const postR = { x: spec.x1, y: spec.y, z: spec.zSill };
  const topL = { x: spec.x1, y: -spec.y, z: spec.zBrow };
  const topR = { x: spec.x1, y: spec.y, z: spec.zBrow };
  const crown = { x: spec.x1 + spec.rake, y: 0, z: spec.zBrow - spec.crown };
  const radius = 0.016;
  addRail(list, postL, topL, radius, FRAME);
  addRail(list, postR, topR, radius, FRAME);
  addRail(list, topL, crown, radius, FRAME);
  addRail(list, crown, topR, radius, FRAME);
}

function addTrainerCockpit(list) {
  const cowl = [0.8, 0.76, 0.64];
  const intake = [0.1, 0.11, 0.12];
  const trainerScreen = {
    x0: 1.02, x1: 1.28, y: 0.58, glareY: 0.24,
    zGlare: -0.22, zSill: -0.05, zBrow: -0.98, rake: 0.04, crown: 0.06,
    gauges: 5, gaugeW: 0.045, gaugeD: 0.07, face: [0.05, 0.16, 0.12],
  };
  addScreen(list, trainerScreen);
  addCoaming(list, trainerScreen, [0.16, 0.34, 0.62]);
  addFuselage(list, [
    { x: 1.42, ry: 0.4, rz: 0.32, cz: 0.08, color: cowl },
    { x: 2.2, ry: 0.38, rz: 0.38, cz: 0.1, color: cowl },
    { x: 2.75, ry: 0.24, rz: 0.26, cz: 0.12, color: cowl },
    { x: 3.02, ry: 0.1, rz: 0.1, cz: 0.12, color: intake },
  ], cowl, 16, null, 'both');
  addSpinner(list, 2.94, 3.58, 0, 0.12, 0.18, cowl);
}

function addComplexCockpit(list) {
  const white = [0.94, 0.95, 0.93];
  const intake = [0.12, 0.13, 0.12];
  const complexScreen = {
    x0: 1.2, x1: 1.52, y: 0.52, glareY: 0.22,
    zGlare: -0.2, zSill: -0.02, zBrow: -1.06, rake: 0.02, crown: 0.12,
    gauges: 4, gaugeW: 0.05, gaugeD: 0.08, face: [0.04, 0.18, 0.1],
  };
  addScreen(list, complexScreen);
  addCoaming(list, complexScreen, [0.13, 0.40, 0.22]);
  addFuselage(list, [
    { x: 1.68, ry: 0.36, rz: 0.3, cz: 0.06, color: white },
    { x: 2.4, ry: 0.32, rz: 0.3, cz: 0.08, color: white },
    { x: 3.05, ry: 0.16, rz: 0.16, cz: 0.1, color: white },
    { x: 3.28, ry: 0.07, rz: 0.07, cz: 0.1, color: intake },
  ], white, 16, null, 'both');
  addSpinner(list, 3.16, 3.92, 0, 0.1, 0.16, white);
}

function addJetCockpit(list) {
  const gray = [0.74, 0.77, 0.82];
  const intake = [0.08, 0.09, 0.11];
  const jetScreen = {
    x0: 1.95, x1: 2.4, y: 0.5, glareY: 0.2,
    zGlare: -0.22, zSill: -0.08, zBrow: -0.88, rake: 0.22, crown: 0.02,
    gauges: 3, gaugeW: 0.07, gaugeD: 0.1, face: [0.08, 0.2, 0.26],
  };
  addScreen(list, jetScreen);
  addCoaming(list, jetScreen, [0.86, 0.40, 0.12]);
  addFuselage(list, [
    { x: 2.7, ry: 0.4, rz: 0.32, cz: 0.08, color: gray },
    { x: 3.6, ry: 0.28, rz: 0.28, cz: 0.07, color: gray },
    { x: 4.5, ry: 0.16, rz: 0.16, cz: 0.05, color: gray },
    { x: 5.35, ry: 0.06, rz: 0.07, cz: 0.035, color: intake },
  ], gray, 16, null, 'both');
}

function trainerAirframe(steps, view, options) {
  const list = [];
  const cream = [0.91, 0.86, 0.73];
  const blue = [0.16, 0.34, 0.62];
  const strut = [0.2, 0.21, 0.24];
  const flapRad = flapRadians(options.flaps);
  addWing(list, {
    rootY: 0.42,
    tipY: 5.5,
    rootLe: 0.72,
    tipLe: 0.48,
    rootChord: 1.52,
    tipChord: 1.02,
    rootThick: 0.17,
    tipThick: 0.07,
    rootZ: -0.58,
    tipZ: -0.78,
    color: blue,
    flapColor: shade(blue, 0.78),
    aileron: shade(blue, 0.88),
    flapRad,
  });
  addFin(list, {
    zRoot: -0.05,
    zTip: -1.48,
    rootLe: -2.15,
    tipLe: -2.72,
    rootChord: 1.15,
    tipChord: 0.62,
    rootThick: 0.08,
    tipThick: 0.035,
    color: blue,
    rudder: [0.55, 0.16, 0.14],
  });
  addWing(list, {
    rootY: 0.08,
    tipY: 1.72,
    rootLe: -2.05,
    tipLe: -2.22,
    rootChord: 0.78,
    tipChord: 0.48,
    rootThick: 0.07,
    tipThick: 0.035,
    rootZ: -0.12,
    tipZ: -0.16,
    color: blue,
    flapColor: shade(blue, 0.86),
    aileron: shade(blue, 0.86),
    flapRad: 0,
  });
  addStrut(list, { x: 0.15, y: 2.15, z: -0.5 }, { x: -0.05, y: 0.38, z: 0.5 }, strut);
  addStrut(list, { x: 0.15, y: -2.15, z: -0.5 }, { x: -0.05, y: -0.38, z: 0.5 }, strut);
  addOrb(list, { x: 0.2, y: 5.48, z: -0.8 }, 0.06, [0.15, 0.82, 0.25], 4);
  addOrb(list, { x: 0.2, y: -5.48, z: -0.8 }, 0.06, [0.9, 0.1, 0.08], 4);
  if (view !== 'cockpit') {
    addOrb(list, { x: 0.78, y: 1.35, z: -0.52 }, 0.045, [0.98, 0.94, 0.82], 4);
    addOrb(list, { x: 0.78, y: -1.35, z: -0.52 }, 0.045, [0.98, 0.94, 0.82], 4);
  }
  if (view === 'cockpit') {
    addTrainerCockpit(list);
    return list;
  }

  const cowl = [0.8, 0.76, 0.64];
  const intake = [0.1, 0.11, 0.12];
  addFuselage(list, [
    { x: -3.45, ry: 0.05, rz: 0.07, cz: 0.02 },
    { x: -2.85, ry: 0.24, rz: 0.28, cz: 0.04 },
    { x: -1.7, ry: 0.42, rz: 0.46, cz: 0.0 },
    { x: -0.45, ry: 0.54, rz: 0.58, cz: -0.06 },
    { x: 0.55, ry: 0.56, rz: 0.58, cz: -0.04 },
    { x: 1.45, ry: 0.46, rz: 0.5, cz: 0.06 },
    { x: 2.25, ry: 0.4, rz: 0.42, cz: 0.1, color: cowl },
    { x: 2.92, ry: 0.34, rz: 0.36, cz: 0.12, color: intake },
  ], cream, 22, blue);
  addOrb(list, { x: -0.35, y: 0, z: -0.82 }, 0.07, [0.95, 0.12, 0.08], 6);
  addOrb(list, { x: -3.42, y: 0, z: 0.02 }, 0.045, [0.95, 0.95, 0.9], 4);
  addCanopy(list, [
    { x: -0.15, ry: 0.34, rz: 0.16, cz: -0.58 },
    { x: 0.45, ry: 0.4, rz: 0.42, cz: -0.5 },
    { x: 1.05, ry: 0.32, rz: 0.34, cz: -0.42 },
    { x: 1.4, ry: 0.16, rz: 0.12, cz: -0.28 },
  ], GLASS, 8);
  addSpinner(list, 2.98, 3.58, 0, 0.12, 0.16, cream);
  addProp(list, { x: 3.08, y: 0, z: 0.12 }, 2, 0.98, 0.22, steps, 0.85);
  addGear(list, options.aircraft, options.aircraft.gearFixed || options.gearDown !== false);
  return list;
}

function complexAirframe(steps, view, options) {
  const list = [];
  const white = [0.94, 0.95, 0.93];
  const green = [0.13, 0.40, 0.22];
  const flapRad = flapRadians(options.flaps);
  addWing(list, {
    rootY: 0.36,
    tipY: 5.6,
    rootLe: 0.42,
    tipLe: 0.05,
    rootChord: 1.48,
    tipChord: 0.78,
    rootThick: 0.15,
    tipThick: 0.055,
    rootZ: 0.22,
    tipZ: 0.06,
    color: green,
    flapColor: shade(green, 0.75),
    aileron: shade(green, 0.86),
    flapRad,
  });
  addFin(list, {
    zRoot: 0.02,
    zTip: -1.42,
    rootLe: -2.35,
    tipLe: -2.95,
    rootChord: 1.2,
    tipChord: 0.58,
    rootThick: 0.07,
    tipThick: 0.03,
    color: green,
    rudder: shade(green, 0.72),
  });
  addWing(list, {
    rootY: 0.06,
    tipY: 1.85,
    rootLe: -2.15,
    tipLe: -2.48,
    rootChord: 0.72,
    tipChord: 0.42,
    rootThick: 0.06,
    tipThick: 0.03,
    rootZ: 0.02,
    tipZ: 0.08,
    color: white,
    flapColor: shade(white, 0.88),
    aileron: shade(white, 0.88),
    flapRad: 0,
  });
  addOrb(list, { x: 0.0, y: 5.55, z: 0.02 }, 0.06, [0.15, 0.82, 0.25], 4);
  addOrb(list, { x: 0.0, y: -5.55, z: 0.02 }, 0.06, [0.9, 0.1, 0.08], 4);
  if (view !== 'cockpit') {
    addOrb(list, { x: 0.55, y: 1.5, z: 0.12 }, 0.045, [0.98, 0.94, 0.82], 4);
    addOrb(list, { x: 0.55, y: -1.5, z: 0.12 }, 0.045, [0.98, 0.94, 0.82], 4);
  }
  if (view === 'cockpit') {
    addComplexCockpit(list);
    return list;
  }

  const intake = [0.12, 0.13, 0.12];
  addFuselage(list, [
    { x: -3.65, ry: 0.045, rz: 0.06, cz: 0.06 },
    { x: -2.9, ry: 0.22, rz: 0.26, cz: 0.06 },
    { x: -1.6, ry: 0.4, rz: 0.42, cz: 0.02 },
    { x: -0.2, ry: 0.48, rz: 0.5, cz: -0.04 },
    { x: 0.9, ry: 0.46, rz: 0.46, cz: -0.02 },
    { x: 1.9, ry: 0.36, rz: 0.36, cz: 0.04 },
    { x: 2.7, ry: 0.32, rz: 0.32, cz: 0.08 },
    { x: 3.2, ry: 0.18, rz: 0.18, cz: 0.1, color: intake },
  ], white, 22, green);
  addOrb(list, { x: -0.15, y: 0, z: -0.72 }, 0.065, [0.95, 0.12, 0.08], 6);
  addOrb(list, { x: -3.6, y: 0, z: 0.04 }, 0.04, [0.95, 0.95, 0.9], 4);
  addCanopy(list, [
    { x: 0.05, ry: 0.28, rz: 0.12, cz: -0.48 },
    { x: 0.7, ry: 0.34, rz: 0.4, cz: -0.46 },
    { x: 1.35, ry: 0.26, rz: 0.28, cz: -0.34 },
    { x: 1.75, ry: 0.1, rz: 0.08, cz: -0.22 },
  ], GLASS, 8);
  addSpinner(list, 3.22, 3.92, 0, 0.1, 0.15, white);
  addProp(list, { x: 3.32, y: 0, z: 0.1 }, 3, 0.92, 0.18, steps, 0.95);
  addGear(list, options.aircraft, options.gearDown !== false);
  return list;
}

function jetAirframe(view, options) {
  const list = [];
  const gray = [0.74, 0.77, 0.82];
  const wing = [0.40, 0.46, 0.54];
  const orange = [0.86, 0.40, 0.12];
  const flapRad = flapRadians(options.flaps);
  addWing(list, {
    rootY: 0.62,
    tipY: 6.75,
    rootLe: 1.02,
    tipLe: -0.85,
    rootChord: 2.45,
    tipChord: 0.78,
    rootThick: 0.18,
    tipThick: 0.05,
    rootZ: 0.2,
    tipZ: 0.02,
    color: wing,
    flapColor: shade(wing, 0.78),
    aileron: shade(wing, 0.88),
    flapRad,
  });
  addFin(list, {
    zRoot: -0.15,
    zTip: -2.15,
    rootLe: -3.55,
    tipLe: -4.35,
    rootChord: 1.55,
    tipChord: 0.95,
    rootThick: 0.09,
    tipThick: 0.04,
    color: orange,
    rudder: shade(orange, 0.75),
  });
  addWing(list, {
    rootY: 0.08,
    tipY: 2.15,
    rootLe: -3.55,
    tipLe: -3.95,
    rootChord: 0.95,
    tipChord: 0.48,
    rootThick: 0.07,
    tipThick: 0.03,
    rootZ: -2.05,
    tipZ: -2.02,
    color: orange,
    flapColor: shade(orange, 0.82),
    aileron: shade(orange, 0.82),
    flapRad: 0,
  });
  // Winglet: a short fin at the tip, swept with the wing.
  for (const side of [1, -1]) {
    const before = list.length;
    addFin(list, {
      zRoot: 0.08,
      zTip: -0.62,
      rootLe: -0.95,
      tipLe: -1.25,
      rootChord: 0.7,
      tipChord: 0.28,
      rootThick: 0.04,
      tipThick: 0.02,
      color: wing,
      rudder: shade(wing, 0.85),
    });
    for (let i = before; i < list.length; i += 11) list[i + 1] += side * 6.72;
  }
  addOrb(list, { x: -1.05, y: 6.72, z: -0.15 }, 0.07, [0.15, 0.82, 0.25], 4);
  addOrb(list, { x: -1.05, y: -6.72, z: -0.15 }, 0.07, [0.9, 0.1, 0.08], 4);
  if (view !== 'cockpit') {
    addOrb(list, { x: 1.15, y: 1.7, z: 0.05 }, 0.05, [0.98, 0.94, 0.82], 4);
    addOrb(list, { x: 1.15, y: -1.7, z: 0.05 }, 0.05, [0.98, 0.94, 0.82], 4);
  }
  if (view === 'cockpit') {
    addJetCockpit(list);
    return list;
  }

  const metal = [0.7, 0.73, 0.78];
  const intake = [0.08, 0.09, 0.11];
  const hot = [0.16, 0.14, 0.13];
  addFuselage(list, [
    { x: -5.35, ry: 0.08, rz: 0.1, cz: 0.02 },
    { x: -4.4, ry: 0.28, rz: 0.32, cz: 0.02 },
    { x: -3.1, ry: 0.5, rz: 0.54, cz: 0.0 },
    { x: -1.4, ry: 0.64, rz: 0.66, cz: -0.02 },
    { x: 0.4, ry: 0.68, rz: 0.68, cz: -0.04 },
    { x: 1.7, ry: 0.58, rz: 0.56, cz: 0.0 },
    { x: 3.0, ry: 0.36, rz: 0.38, cz: 0.06 },
    { x: 4.15, ry: 0.2, rz: 0.22, cz: 0.06 },
    { x: 5.15, ry: 0.08, rz: 0.09, cz: 0.04 },
    { x: 5.65, ry: 0.015, rz: 0.015, cz: 0.03 },
  ], gray, 22, [0.32, 0.44, 0.58]);
  addOrb(list, { x: 0.6, y: 0, z: -0.9 }, 0.08, [0.95, 0.14, 0.1], 6);
  addOrb(list, { x: -5.3, y: 0, z: 0.0 }, 0.05, [0.95, 0.95, 0.9], 4);
  addCanopy(list, [
    { x: 0.85, ry: 0.28, rz: 0.1, cz: -0.62 },
    { x: 1.7, ry: 0.38, rz: 0.36, cz: -0.58 },
    { x: 2.45, ry: 0.3, rz: 0.26, cz: -0.42 },
    { x: 2.95, ry: 0.1, rz: 0.08, cz: -0.24 },
  ], GLASS, 8);
  for (const side of [1, -1]) {
    addOffsetFuselage(list, [
      { x: -2.35, ry: 0.34, rz: 0.32, cz: 0.22, color: intake, mat: 2 },
      { x: -2.7, ry: 0.4, rz: 0.36, cz: 0.22, color: metal, mat: 2 },
      { x: -3.7, ry: 0.36, rz: 0.32, cz: 0.2, color: metal, mat: 2 },
      { x: -4.55, ry: 0.26, rz: 0.24, cz: 0.18, color: hot, mat: 2 },
    ], metal, 12, side * 1.15);
    addStrut(
      list,
      { x: -3.3, y: side * 0.62, z: 0.15 },
      { x: -3.3, y: side * 1.05, z: 0.22 },
      shade(metal, 0.8),
    );
  }
  addGear(list, options.aircraft, options.gearDown !== false);
  return list;
}

function addFighterCockpit(list) {
  const gray = [0.62, 0.66, 0.6];
  const intake = [0.07, 0.08, 0.09];
  const screen = {
    x0: 2.05, x1: 2.55, y: 0.42, glareY: 0.16,
    zGlare: -0.18, zSill: -0.04, zBrow: -0.98, rake: 0.16, crown: 0.04,
    gauges: 3, gaugeW: 0.055, gaugeD: 0.08, face: [0.05, 0.16, 0.12],
  };
  addScreen(list, screen);
  addCoaming(list, screen, [0.15, 0.28, 0.46]);
  addFuselage(list, [
    { x: 2.75, ry: 0.32, rz: 0.26, cz: 0.04, color: gray },
    { x: 3.7, ry: 0.22, rz: 0.2, cz: 0.05, color: gray },
    { x: 4.7, ry: 0.1, rz: 0.1, cz: 0.04, color: gray },
    { x: 5.55, ry: 0.03, rz: 0.035, cz: 0.03, color: intake },
  ], gray, 16, null, 'both');
}

function fighterAirframe(steps, view, options) {
  const list = [];
  const gray = [0.62, 0.66, 0.6];
  const wing = [0.34, 0.38, 0.36];
  const blue = [0.15, 0.24, 0.42];
  const flapRad = flapRadians(options.flaps);
  addWing(list, {
    rootY: 0.55,
    tipY: 4.55,
    rootLe: 0.55,
    tipLe: -1.85,
    rootChord: 2.7,
    tipChord: 0.72,
    rootThick: 0.14,
    tipThick: 0.04,
    rootZ: 0.16,
    tipZ: 0.28,
    color: wing,
    flapColor: shade(wing, 0.78),
    aileron: shade(wing, 0.88),
    flapRad,
  });
  addFin(list, {
    zRoot: -0.05,
    zTip: -2.05,
    rootLe: -4.15,
    tipLe: -4.85,
    rootChord: 1.7,
    tipChord: 0.85,
    rootThick: 0.08,
    tipThick: 0.035,
    color: blue,
    rudder: shade(blue, 0.75),
  });
  addWing(list, {
    rootY: 0.08,
    tipY: 1.85,
    rootLe: -4.05,
    tipLe: -4.55,
    rootChord: 1.15,
    tipChord: 0.42,
    rootThick: 0.06,
    tipThick: 0.025,
    rootZ: -0.02,
    tipZ: 0.02,
    color: gray,
    flapColor: shade(gray, 0.82),
    aileron: shade(gray, 0.82),
    flapRad: 0,
  });
  addOrb(list, { x: -2.05, y: 4.5, z: 0.22 }, 0.06, [0.15, 0.82, 0.25], 4);
  addOrb(list, { x: -2.05, y: -4.5, z: 0.22 }, 0.06, [0.9, 0.1, 0.08], 4);
  if (view !== 'cockpit') {
    addOrb(list, { x: 0.4, y: 1.15, z: 0.02 }, 0.045, [0.98, 0.94, 0.82], 4);
    addOrb(list, { x: 0.4, y: -1.15, z: 0.02 }, 0.045, [0.98, 0.94, 0.82], 4);
  }
  if (view === 'cockpit') {
    addFighterCockpit(list);
    return list;
  }

  const metal = [0.58, 0.62, 0.58];
  const intake = [0.07, 0.08, 0.09];
  const hot = [0.22, 0.16, 0.12];
  addFuselage(list, [
    { x: -5.15, ry: 0.16, rz: 0.16, cz: 0.02 },
    { x: -4.2, ry: 0.42, rz: 0.38, cz: 0.02 },
    { x: -2.6, ry: 0.58, rz: 0.52, cz: 0.0 },
    { x: -0.8, ry: 0.62, rz: 0.55, cz: -0.02 },
    { x: 0.9, ry: 0.55, rz: 0.48, cz: 0.0 },
    { x: 2.3, ry: 0.38, rz: 0.32, cz: 0.04 },
    { x: 3.6, ry: 0.22, rz: 0.2, cz: 0.05 },
    { x: 4.7, ry: 0.1, rz: 0.1, cz: 0.04 },
    { x: 5.55, ry: 0.025, rz: 0.03, cz: 0.03 },
  ], gray, 20, blue);
  addCanopy(list, [
    { x: 0.85, ry: 0.22, rz: 0.08, cz: -0.52 },
    { x: 1.45, ry: 0.36, rz: 0.32, cz: -0.62 },
    { x: 2.05, ry: 0.28, rz: 0.22, cz: -0.48 },
    { x: 2.45, ry: 0.1, rz: 0.08, cz: -0.28 },
  ], GLASS, 8);
  addOrb(list, { x: 1.15, y: 0, z: -0.95 }, 0.07, [0.95, 0.14, 0.1], 6);
  for (const side of [1, -1]) {
    addOffsetFuselage(list, [
      { x: 0.15, ry: 0.22, rz: 0.16, cz: 0.18, color: intake, mat: 2 },
      { x: -0.35, ry: 0.28, rz: 0.2, cz: 0.16, color: metal, mat: 2 },
      { x: -1.15, ry: 0.2, rz: 0.14, cz: 0.14, color: metal, mat: 2 },
    ], metal, 10, side * 0.72);
  }
  addOffsetFuselage(list, [
    { x: -4.15, ry: 0.22, rz: 0.22, cz: 0.02, color: hot, mat: 2 },
    { x: -4.85, ry: 0.16, rz: 0.16, cz: 0.02, color: intake, mat: 2 },
  ], hot, 12, 0);
  addGear(list, options.aircraft, options.gearDown !== false);
  return list;
}

export function trainerAirframePanels(steps = 0, view = 'chase', options = {}) {
  return trainerAirframe(steps, view, options);
}

export function complexAirframePanels(steps = 0, view = 'chase', options = {}) {
  return complexAirframe(steps, view, options);
}

export function jetAirframePanels(view = 'chase', options = {}) {
  return jetAirframe(view, options);
}

export function fighterAirframePanels(steps = 0, view = 'chase', options = {}) {
  return fighterAirframe(steps, view, options);
}
