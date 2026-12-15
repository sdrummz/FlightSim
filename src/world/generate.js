import { placeCity } from './city.js';
import { stampPads } from './terrain.js';

// Seeded worlds. The built-in world stays hand-checked. This generator is a
// pure function of the seed string: same seed, same airports, same heights.

const NM = 1852;
const FT = 0.3048;
const REGION_NM = 90;

// The light jet cruises near 340 knots, so ten minutes is about 57 nm.
// Legs sit closer than that, about 12 to 40 nm: still a real hop, still
// one shore, and a shorter trip than the old 55 nm corner.
export const MIN_LEG_NM = 12;
export const MAX_LEG_NM = 40;

export const LONG_RUNWAY_M = 5000 * FT;
export const SHORT_RUNWAY_M = 3000 * FT;
export const ELEVATION_SPLIT_M = 2000 * FT;

const ONSETS = ['b', 'd', 'f', 'k', 'l', 'm', 'n', 'p', 'r', 's', 't', 'v'];
const VOWELS = ['a', 'e', 'i', 'o', 'u'];
const CODAS = ['', '', 'n', 'l', 'r', 's'];
const BLOCKED = [
  'anal', 'bitch', 'chink', 'cock', 'cunt', 'dick', 'dyke', 'fag', 'fuck',
  'gook', 'kike', 'nazi', 'nigg', 'paki', 'piss', 'porn', 'rape', 'retard',
  'shit', 'slut', 'spic', 'tit', 'twat', 'wank', 'whor',
];
const SUFFIXES = ['Field', 'Strip', 'Mesa', 'Creek'];
const HEADING_OFFSETS = [0, 50, 95, 145];

export function hashSeed(text) {
  let hash = 0x811c9dc5;
  const value = String(text);
  for (let i = 0; i < value.length; i += 1) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

export function mulberry32(seed) {
  let state = seed >>> 0;
  return function next() {
    state = (state + 0x6D2B79F5) | 0;
    let t = Math.imul(state ^ (state >>> 15), state | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pick(rng, list) {
  return list[Math.floor(rng() * list.length)];
}

function syllable(rng) {
  return pick(rng, ONSETS) + pick(rng, VOWELS) + pick(rng, CODAS);
}

function acceptable(text) {
  const lower = text.toLowerCase();
  return BLOCKED.every((stem) => !lower.includes(stem));
}

function word(rng, count) {
  for (let attempt = 0; attempt < 16; attempt += 1) {
    let text = '';
    for (let i = 0; i < count; i += 1) text += syllable(rng);
    if (acceptable(text)) return text[0].toUpperCase() + text.slice(1);
  }
  return 'Nori';
}

function slug(name) {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

export function freshSeed() {
  const alphabet = 'abcdefghjkmnpqrstuvwxyz23456789';
  let seed = '';
  for (let i = 0; i < 6; i += 1) {
    seed += alphabet[Math.floor(Math.random() * alphabet.length)];
  }
  return seed;
}

function hillTerms(rng) {
  const terms = [];
  for (let i = 0; i < 4; i += 1) {
    terms.push({
      amp: 18 + rng() * 42,
      freqX: 8000 + rng() * 14000,
      freqY: 8000 + rng() * 14000,
      phase: rng() * Math.PI * 2,
    });
  }
  return terms;
}

function centroid(points) {
  let x = 0;
  let y = 0;
  for (const point of points) {
    x += point.x;
    y += point.y;
  }
  return { x: x / points.length, y: y / points.length };
}

// One coastline, past the outermost field, so the map shows a shore
// instead of a tiled sea.
function placeShore(rng, points) {
  const center = centroid(points);
  const angle = rng() * Math.PI * 2;
  const nx = Math.cos(angle);
  const ny = Math.sin(angle);
  let reach = 0;
  for (const point of points) {
    const along = (point.x - center.x) * nx + (point.y - center.y) * ny;
    if (along > reach) reach = along;
  }
  return {
    cx: center.x,
    cy: center.y,
    nx,
    ny,
    distance: reach + 4500,
  };
}

function placePeak(rng, shore, points) {
  const amp = 300 + rng() * 120;
  const radius = 4000 + rng() * 2000;
  let best = null;
  let bestClear = -1;
  for (let i = 0; i < 8; i += 1) {
    for (let j = -2; j <= 2; j += 1) {
      const along = -2500 - i * 4000;
      const coast = j * 4500;
      const candidate = {
        x: shore.cx + shore.nx * along - shore.ny * coast,
        y: shore.cy + shore.ny * along + shore.nx * coast,
      };
      let clear = Infinity;
      for (const point of points) {
        clear = Math.min(clear, Math.hypot(point.x - candidate.x, point.y - candidate.y));
      }
      if (clear > bestClear) {
        best = candidate;
        bestClear = clear;
      }
    }
  }
  return { x: best.x, y: best.y, amp, radius };
}

function hillHeight(terrain, x, y) {
  let height = 0;
  for (const term of terrain.hills) {
    height += term.amp * Math.sin(x / term.freqX + term.phase) * Math.cos(y / term.freqY);
  }
  height = Math.max(-24, Math.min(70, height));
  const peak = terrain.peak;
  const dx = (x - peak.x) / peak.radius;
  const dy = (y - peak.y) / peak.radius;
  height += peak.amp * Math.exp(-(dx * dx + dy * dy));
  const dry = Math.max(6, height);
  const shore = terrain.shore;
  const along = (x - shore.cx) * shore.nx + (y - shore.cy) * shore.ny;
  const past = along - shore.distance;
  if (past <= 0) return dry;
  return dry - Math.min(90, (past / 2500) * 90);
}

function runwayNumber(heading) {
  let number = Math.round((((heading % 360) + 360) % 360) / 10) % 36;
  if (number === 0) number = 36;
  return String(number).padStart(2, '0');
}

function runwayIdent(heading) {
  const primary = runwayNumber(heading);
  const opposite = runwayNumber(heading + 180);
  const pair = [opposite, primary].sort();
  return `${pair[0]}-${pair[1]}`;
}

export function headingSpread(headings) {
  const orientation = headings.map((heading) => ((heading % 180) + 180) % 180);
  let spread = 0;
  for (let i = 0; i < orientation.length; i += 1) {
    for (let j = i + 1; j < orientation.length; j += 1) {
      let delta = Math.abs(orientation[i] - orientation[j]);
      delta = Math.min(delta, 180 - delta);
      if (delta > spread) spread = delta;
    }
  }
  return spread;
}

function pairDistancesNm(points) {
  const distances = [];
  for (let i = 0; i < points.length; i += 1) {
    for (let j = i + 1; j < points.length; j += 1) {
      distances.push(Math.hypot(points[i].x - points[j].x, points[i].y - points[j].y) / NM);
    }
  }
  return distances;
}

function insideRegion(point) {
  return Math.abs(point.x) <= REGION_NM * NM && Math.abs(point.y) <= REGION_NM * NM;
}

function separated(placed, candidate) {
  return placed.every((point) => {
    const distance = Math.hypot(point.x - candidate.x, point.y - candidate.y) / NM;
    return distance >= MIN_LEG_NM && distance <= MAX_LEG_NM;
  });
}

function layoutOk(points) {
  return points.length === 4 && points.every(insideRegion) && pairDistancesNm(points).every((distance) => (
    distance >= MIN_LEG_NM && distance <= MAX_LEG_NM
  ));
}

// Rejection-sample one airport inside the annulus of the ones already placed.
function rejectPoint(rng, placed) {
  for (let attempt = 0; attempt < 240; attempt += 1) {
    let x;
    let y;
    if (placed.length === 0) {
      x = (rng() - 0.5) * 24 * NM;
      y = (rng() - 0.5) * 24 * NM;
    } else {
      const anchor = placed[Math.floor(rng() * placed.length)];
      const distance = (MIN_LEG_NM + 1.5 + rng() * (MAX_LEG_NM - MIN_LEG_NM - 10)) * NM;
      const angle = rng() * Math.PI * 2;
      x = anchor.x + Math.cos(angle) * distance;
      y = anchor.y + Math.sin(angle) * distance;
    }
    const candidate = { x, y };
    if (insideRegion(candidate) && separated(placed, candidate)) return candidate;
  }
  return null;
}

function diamond(rng, jitter) {
  // Neighbors sit radius * √2 apart and opposite corners sit 2 * radius apart.
  // The fixed diamond stays inside the leg limits even at the extremes.
  const radius = (jitter ? 14.2 + rng() * 2.4 : 16.4 + rng() * 1.1) * NM;
  const cx = (rng() - 0.5) * 16 * NM;
  const cy = (rng() - 0.5) * 16 * NM;
  const rot = rng() * Math.PI * 2;
  const points = [];
  for (let i = 0; i < 4; i += 1) {
    const spread = jitter ? (rng() - 0.5) * 0.18 : 0;
    const radial = jitter ? 1 + (rng() - 0.5) * 0.06 : 1;
    const angle = rot + i * (Math.PI / 2) + spread;
    points.push({
      x: cx + Math.cos(angle) * radius * radial,
      y: cy + Math.sin(angle) * radius * radial,
    });
  }
  return points;
}

function placeAirports(rng) {
  for (let attempt = 0; attempt < 60; attempt += 1) {
    const placed = [];
    let failed = false;
    for (let i = 0; i < 4; i += 1) {
      const point = rejectPoint(rng, placed);
      if (!point) {
        failed = true;
        break;
      }
      placed.push(point);
    }
    if (!failed && layoutOk(placed)) return placed;
  }
  for (let attempt = 0; attempt < 24; attempt += 1) {
    const points = diamond(rng, true);
    if (layoutOk(points)) return points;
  }
  const points = diamond(rng, false);
  if (!layoutOk(points)) {
    throw new Error('Seeded airport placement missed the separation rules');
  }
  return points;
}

function roles(rng) {
  const base = rng() * 360;
  const low = 6 + rng() * 18;
  const high = low + ELEVATION_SPLIT_M + 1 + rng() * (600 * FT);
  return [
    {
      suffix: SUFFIXES[0],
      elevation: low,
      length: LONG_RUNWAY_M + rng() * (1400 * FT),
      heading: (base + HEADING_OFFSETS[0]) % 360,
    },
    {
      suffix: SUFFIXES[1],
      elevation: low + 25 + rng() * 80,
      length: (2100 + rng() * 800) * FT,
      heading: (base + HEADING_OFFSETS[1]) % 360,
    },
    {
      suffix: SUFFIXES[2],
      elevation: high,
      length: (3400 + rng() * 900) * FT,
      heading: (base + HEADING_OFFSETS[2]) % 360,
    },
    {
      suffix: SUFFIXES[3],
      elevation: low + 40 + rng() * 120,
      length: (3600 + rng() * 1100) * FT,
      heading: (base + HEADING_OFFSETS[3]) % 360,
    },
  ];
}

function makeAirport(rng, role, position, usedIds) {
  const name = `${word(rng, 2)} ${role.suffix}`;
  let id = slug(name);
  let extra = 2;
  while (usedIds.has(id)) {
    id = `${slug(name)}-${extra}`;
    extra += 1;
  }
  usedIds.add(id);
  const heading = role.heading;
  const radians = heading * Math.PI / 180;
  const length = role.length;
  const threshold = {
    x: position.x - Math.cos(radians) * length / 2,
    y: position.y - Math.sin(radians) * length / 2,
  };
  return {
    id,
    name,
    elevation: role.elevation,
    position: { x: position.x, y: position.y },
    padInner: length / 2 + 250,
    padOuter: length / 2 + 250 + 2200,
    runways: [
      {
        id: runwayIdent(heading),
        name: runwayNumber(heading),
        heading,
        length,
        width: 30,
        surface: 'asphalt',
        threshold,
      },
    ],
  };
}

export function generateWorld(seed) {
  const text = String(seed);
  const rng = mulberry32(hashSeed(text));
  const hills = hillTerms(rng);
  const assigned = roles(rng);
  const points = placeAirports(rng);
  const shore = placeShore(rng, points);
  const terrain = { base: 0, hills, shore, peak: placePeak(rng, shore, points) };
  const usedIds = new Set();
  const airports = assigned.map((role, index) => makeAirport(rng, role, points[index], usedIds));
  const name = `${word(rng, 2)} ${word(rng, 2)}`;
  const heightAt = (x, y) => stampPads(terrain.base + hillHeight(terrain, x, y), x, y, airports);
  const city = placeCity({
    seed: text,
    airports,
    terrain,
    height: heightAt,
    rng: mulberry32(hashSeed(`${text}:city`)),
    hashed: hashSeed(`${text}:city`),
  });
  return {
    id: `seed:${text}`,
    name,
    seed: text,
    airports,
    city,
    wind: { x: 0, y: 0, z: 0 },
    terrain,
    height(x, y) {
      return stampPads(terrain.base + hillHeight(terrain, x, y), x, y, airports);
    },
  };
}

export function worldReport(world) {
  const lengths = world.airports.map((airport) => airport.runways[0].length);
  const elevations = world.airports.map((airport) => airport.elevation);
  const headings = world.airports.map((airport) => airport.runways[0].heading);
  const distances = pairDistancesNm(world.airports.map((airport) => airport.position));
  return {
    long: Math.max(...lengths) >= LONG_RUNWAY_M,
    short: Math.min(...lengths) <= SHORT_RUNWAY_M,
    elevation: Math.max(...elevations) - Math.min(...elevations) >= ELEVATION_SPLIT_M - 1e-6,
    headings: headingSpread(headings) > 20,
    separation: distances.every((distance) => (
      distance >= MIN_LEG_NM - 1e-6 && distance <= MAX_LEG_NM + 1e-6
    )),
    inside: world.airports.every((airport) => (
      Math.abs(airport.position.x) <= REGION_NM * NM + 1
      && Math.abs(airport.position.y) <= REGION_NM * NM + 1
    )),
  };
}
