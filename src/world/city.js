// One city per world. A single street grid with a downtown, a park, and a
// ragged edge. It is not repeated across the map.

export const CITY_BLOCK = 64;
export const CITY_COLS = 14;
export const CITY_ROWS = 12;
export const CITY_HALF_X = (CITY_COLS * CITY_BLOCK) / 2;
export const CITY_HALF_Y = (CITY_ROWS * CITY_BLOCK) / 2;

const NAMES = [
  'Ashford', 'Calder', 'Elmford', 'Harrow', 'Lindon', 'Marlow', 'Nesbit', 'Oakend',
  'Pember', 'Quill', 'Redwick', 'Sable', 'Tern', 'Ulver', 'Wesker', 'Yarrow',
];

const WALLS = [
  [0.74, 0.68, 0.58],
  [0.62, 0.40, 0.32],
  [0.80, 0.78, 0.74],
  [0.52, 0.58, 0.64],
  [0.70, 0.48, 0.36],
  [0.48, 0.52, 0.56],
];

const ROOFS = [
  [0.30, 0.32, 0.34],
  [0.42, 0.26, 0.22],
  [0.26, 0.28, 0.30],
  [0.46, 0.50, 0.54],
];

function mix32(a, b) {
  let n = Math.imul(a | 0, 374761393) ^ Math.imul(b | 0, 668265263);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return (n >>> 0) / 4294967296;
}

function reachOf(city) {
  return Math.hypot(city.halfX, city.halfY);
}

// Local +x follows the city heading (north, then east). Local +y is to the right.
export function cityToNed(city, lx, ly) {
  const c = Math.cos(city.heading);
  const s = Math.sin(city.heading);
  return {
    x: city.x + c * lx - s * ly,
    y: city.y + s * lx + c * ly,
  };
}

export function nedToCity(city, x, y) {
  const dx = x - city.x;
  const dy = y - city.y;
  const c = Math.cos(city.heading);
  const s = Math.sin(city.heading);
  return {
    x: c * dx + s * dy,
    y: -s * dx + c * dy,
  };
}

export function insideCity(city, x, y, margin = 0) {
  if (!city) return false;
  const local = nedToCity(city, x, y);
  return Math.abs(local.x) <= city.halfX + margin && Math.abs(local.y) <= city.halfY + margin;
}

function segmentDistance(px, py, ax, ay, bx, by) {
  const abx = bx - ax;
  const aby = by - ay;
  const length2 = abx * abx + aby * aby || 1;
  let t = ((px - ax) * abx + (py - ay) * aby) / length2;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (ax + abx * t), py - (ay + aby * t));
}

// The footprint stays off the pavement and off the flat airport pad.
export function cityMissesRunways(city, airports, gap = 160) {
  const reach = reachOf(city) + gap;
  for (const airport of airports ?? []) {
    const pad = (airport.padOuter ?? 0) + reach;
    if (Math.hypot(city.x - airport.position.x, city.y - airport.position.y) < pad) return false;
    for (const runway of airport.runways ?? []) {
      const heading = runway.heading * Math.PI / 180;
      const endX = runway.threshold.x + Math.cos(heading) * runway.length;
      const endY = runway.threshold.y + Math.sin(heading) * runway.length;
      const distance = segmentDistance(city.x, city.y, runway.threshold.x, runway.threshold.y, endX, endY);
      if (distance < runway.width / 2 + reach) return false;
    }
  }
  return true;
}

export function harborCity() {
  return {
    name: 'Redford',
    x: 4700,
    y: 780,
    heading: 18 * Math.PI / 180,
    halfX: CITY_HALF_X,
    halfY: CITY_HALF_Y,
    seed: 1,
  };
}

function heightRange(city, height) {
  const samples = [];
  for (const sx of [-1, 0, 1]) {
    for (const sy of [-1, 0, 1]) {
      const ned = cityToNed(city, sx * city.halfX * 0.85, sy * city.halfY * 0.85);
      samples.push(height(ned.x, ned.y));
    }
  }
  return { min: Math.min(...samples), max: Math.max(...samples) };
}

function inland(city, terrain, height) {
  const samples = [
    { x: city.x, y: city.y },
    cityToNed(city, city.halfX, city.halfY),
    cityToNed(city, -city.halfX, -city.halfY),
    cityToNed(city, city.halfX, -city.halfY),
    cityToNed(city, -city.halfX, city.halfY),
  ];
  for (const point of samples) {
    if (height(point.x, point.y) < 5) return false;
    if (!terrain?.shore) continue;
    const shore = terrain.shore;
    const along = (point.x - shore.cx) * shore.nx + (point.y - shore.cy) * shore.ny;
    if (along - shore.distance > -1800) return false;
  }
  if (terrain?.peak) {
    const peak = terrain.peak;
    const distance = Math.hypot(city.x - peak.x, city.y - peak.y);
    if (distance < peak.radius * 0.5) return false;
  }
  return true;
}

// Inland of the lowest field, far enough that the pad and the runways stay clear.
export function placeCity(spec) {
  const { seed, airports, terrain, height, rng, hashed } = spec;
  const name = NAMES[Math.floor(rng() * NAMES.length)];
  const heading = rng() * Math.PI;
  const low = airports.reduce((best, airport) => (
    airport.elevation < best.elevation ? airport : best
  ));
  const shore = terrain?.shore;
  const inlandDir = shore
    ? { x: -shore.nx, y: -shore.ny }
    : { x: 1, y: 0 };
  const side = { x: -inlandDir.y, y: inlandDir.x };
  const reach = Math.hypot(CITY_HALF_X, CITY_HALF_Y) + 160;
  const base = (low.padOuter ?? 2000) + reach + 350;

  function candidate(dist, lateral) {
    return {
      name,
      x: low.position.x + inlandDir.x * dist + side.x * lateral,
      y: low.position.y + inlandDir.y * dist + side.y * lateral,
      heading,
      halfX: CITY_HALF_X,
      halfY: CITY_HALF_Y,
      seed: hashed,
    };
  }

  function legal(city, gentle) {
    if (!cityMissesRunways(city, airports)) return false;
    if (!inland(city, terrain, height)) return false;
    if (!gentle) return true;
    const range = heightRange(city, height);
    return range.max - range.min < 22 && range.min > 5;
  }

  for (let i = 0; i < 40; i += 1) {
    const dist = base + (i % 8) * 700;
    const lateral = (Math.floor(i / 8) - 2) * 820;
    const city = candidate(dist, lateral);
    if (legal(city, true)) return city;
  }
  for (let i = 0; i < 40; i += 1) {
    const dist = base + 1200 + (i % 8) * 900;
    const lateral = (Math.floor(i / 8) - 2) * 1100;
    const city = candidate(dist, lateral);
    if (legal(city, false)) return city;
  }
  throw new Error(`No city site for seed ${seed}`);
}

function lotHash(seed, i, j) {
  return mix32(seed + i * 13, j * 17 + 3);
}

// Blocks, roads, a park, and a few towers. Coordinates are city-local meters.
export function cityLayout(city) {
  const buildings = [];
  const roads = [];
  const parks = [];
  const originX = -CITY_HALF_X;
  const originY = -CITY_HALF_Y;
  const avenueCol = 7;
  const avenueRow = 6;

  const roadWidth = (acrossAvenue) => (acrossAvenue ? 22 : 12);

  for (let i = 0; i <= CITY_COLS; i += 1) {
    const wide = i === avenueCol;
    const width = roadWidth(wide);
    const x = originX + i * CITY_BLOCK;
    roads.push({
      lx: x - width / 2,
      ly: originY,
      w: width,
      d: CITY_ROWS * CITY_BLOCK,
      across: true,
    });
  }
  for (let j = 0; j <= CITY_ROWS; j += 1) {
    const wide = j === avenueRow;
    const width = roadWidth(wide);
    const y = originY + j * CITY_BLOCK;
    roads.push({
      lx: originX,
      ly: y - width / 2,
      w: CITY_COLS * CITY_BLOCK,
      d: width,
      across: false,
    });
  }

  for (let i = 0; i < CITY_COLS; i += 1) {
    for (let j = 0; j < CITY_ROWS; j += 1) {
      const west = i === avenueCol ? 22 : 12;
      const south = j === avenueRow ? 22 : 12;
      const east = i + 1 === avenueCol ? 22 : 12;
      const north = j + 1 === avenueRow ? 22 : 12;
      const lotX = originX + i * CITY_BLOCK + west / 2;
      const lotY = originY + j * CITY_BLOCK + south / 2;
      const lotW = CITY_BLOCK - west / 2 - east / 2;
      const lotD = CITY_BLOCK - south / 2 - north / 2;
      const h = lotHash(city.seed, i, j);
      const park = (i === 2 && j === 5) || (i === 2 && j === 6) || (i === 3 && j === 5) || (i === 10 && j === 3);
      if (park) {
        parks.push({ lx: lotX, ly: lotY, w: lotW, d: lotD });
        continue;
      }
      const edge = i === 0 || j === 0 || i === CITY_COLS - 1 || j === CITY_ROWS - 1;
      const core = i >= 5 && i <= 9 && j >= 4 && j <= 8;
      const mid = i >= 3 && i <= 11 && j >= 2 && j <= 10;
      let height = 0;
      if (core) height = h > 0.84 ? 72 + h * 26 : 24 + h * 40;
      else if (mid) height = 11 + h * 16;
      else if (!edge || h > 0.42) height = 6 + h * 9;
      if (height < 5) continue;
      const fill = 0.72 + h * 0.22;
      const w = lotW * fill * (0.82 + lotHash(city.seed, j, i) * 0.18);
      const d = lotD * fill * (0.78 + lotHash(city.seed, i + 4, j + 9) * 0.22);
      const jitterX = (lotHash(city.seed, i + 2, j + 1) - 0.5) * (lotW - w) * 0.8;
      const jitterY = (lotHash(city.seed, i + 8, j + 5) - 0.5) * (lotD - d) * 0.8;
      const wall = WALLS[Math.floor(h * WALLS.length) % WALLS.length];
      const roof = ROOFS[Math.floor(lotHash(city.seed, j + 3, i + 6) * ROOFS.length) % ROOFS.length];
      buildings.push({
        lx: lotX + (lotW - w) / 2 + jitterX,
        ly: lotY + (lotD - d) / 2 + jitterY,
        w,
        d,
        h: height,
        wall,
        roof,
        crown: height > 38,
      });
    }
  }

  return { buildings, roads, parks };
}
