import { stampPads } from './terrain.js';

// Seeded worlds. The built-in world stays hand-checked. This generator is a
// pure function of the seed string: same seed, same airports, same heights.

const NM = 1852;
const FT = 0.3048;
const REGION_NM = 100;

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
      amp: 24 + rng() * 110,
      freqX: 900 + rng() * 2200,
      freqY: 900 + rng() * 2200,
      phase: rng() * Math.PI * 2,
    });
  }
  return terms;
}

function hillHeight(terms, x, y) {
  let height = 0;
  for (const term of terms) {
    height += term.amp * Math.sin(x / term.freqX + term.phase) * Math.cos(y / term.freqY);
  }
  // The swell and the basin reuse the first term's phase, so they do not
  // draw another random number and the airports stay where the seed put them.
  const phase = terms[0] ? terms[0].phase : 0;
  height += 220 * Math.sin(x / 5200 + phase) * Math.cos(y / 6100);
  const basin = Math.max(0, Math.sin(x / 9800 + phase) * Math.cos(y / 7400));
  height -= 90 * basin;
  return height;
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
    return distance >= 15 && distance <= 80;
  });
}

function layoutOk(points) {
  return points.length === 4 && points.every(insideRegion) && pairDistancesNm(points).every((distance) => (
    distance >= 15 && distance <= 80
  ));
}

// Rejection-sample one airport inside the annulus of the ones already placed.
function rejectPoint(rng, placed) {
  for (let attempt = 0; attempt < 240; attempt += 1) {
    let x;
    let y;
    if (placed.length === 0) {
      x = (rng() - 0.5) * 40 * NM;
      y = (rng() - 0.5) * 40 * NM;
    } else {
      const anchor = placed[Math.floor(rng() * placed.length)];
      const distance = (20 + rng() * 45) * NM;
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
  const radius = (24 + rng() * 12) * NM;
  const cx = (rng() - 0.5) * 24 * NM;
  const cy = (rng() - 0.5) * 24 * NM;
  const rot = rng() * Math.PI * 2;
  const points = [];
  for (let i = 0; i < 4; i += 1) {
    const spread = jitter ? (rng() - 0.5) * 0.34 : 0;
    const radial = jitter ? 1 + (rng() - 0.5) * 0.1 : 1;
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
  const terrain = { base: 0, hills: hillTerms(rng) };
  const assigned = roles(rng);
  const points = placeAirports(rng);
  const usedIds = new Set();
  const airports = assigned.map((role, index) => makeAirport(rng, role, points[index], usedIds));
  const name = `${word(rng, 2)} ${word(rng, 2)}`;
  return {
    id: `seed:${text}`,
    name,
    seed: text,
    airports,
    wind: { x: 0, y: 0, z: 0 },
    terrain,
    height(x, y) {
      return stampPads(terrain.base + hillHeight(terrain.hills, x, y), x, y, airports);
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
    separation: distances.every((distance) => distance >= 15 - 1e-6 && distance <= 80 + 1e-6),
    inside: world.airports.every((airport) => (
      Math.abs(airport.position.x) <= REGION_NM * NM + 1
      && Math.abs(airport.position.y) <= REGION_NM * NM + 1
    )),
  };
}
