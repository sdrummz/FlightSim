import { east, harbor, mesa, north } from './airports.js';
import { harborCity } from './city.js';

// Terrain height is a pure function of north and east, in meters.
// Hills, one mountain, and a western sea are blended flat inside each
// airport pad so the runway stays level.

function hills(x, y) {
  const roll = 16 * Math.sin(x / 2800) * Math.cos(y / 3200)
    + 8 * Math.sin(x / 1600 + 1.3) * Math.sin(y / 1900);
  // A low hill just northeast of Harbor, beside the departure path.
  const foreX = (x - 2800) / 900;
  const foreY = (y - 1400) / 900;
  const fore = 70 * Math.exp(-(foreX * foreX + foreY * foreY));
  // Hills between Harbor and East Strip. The crest stays under a pattern altitude.
  const beside = Math.exp(-((y - 4800) * (y - 4800)) / (1400 * 1400));
  const ridge = 150 * beside * Math.max(0, Math.sin((x + 1600) / 2600));
  // A snowy peak northeast of Harbor, east of the route to North Field.
  const peakX = (x - 9000) / 2400;
  const peakY = (y - 3500) / 1800;
  const peak = 620 * Math.exp(-(peakX * peakX + peakY * peakY));
  // Open water west of the fields. The drop starts outside Harbor's pad.
  const west = Math.max(0, (-y - 1900) / 1400);
  const sea = -110 * Math.min(1, west);
  // Keep the ripples from digging ponds inland. The west side is the water.
  const dry = Math.max(-4, roll + fore + ridge + peak);
  return dry + sea;
}

function padBlend(airport, x, y) {
  const radius = Math.hypot(x - airport.position.x, y - airport.position.y);
  if (radius <= airport.padInner) return 0;
  if (radius >= airport.padOuter) return 1;
  const t = (radius - airport.padInner) / (airport.padOuter - airport.padInner);
  return t * t * (3 - 2 * t);
}

// Blend the surrounding height toward each airport elevation. Inside the
// inner pad the result is exactly that elevation, so the runway is level.
export function stampPads(base, x, y, airports) {
  let height = base;
  for (const airport of airports) {
    const blend = padBlend(airport, x, y);
    height = airport.elevation + (height - airport.elevation) * blend;
  }
  return height;
}

export function terrainHeight(x, y, airports = [harbor, north, east, mesa]) {
  return stampPads(harbor.elevation + hills(x, y), x, y, airports);
}

export function createBuiltInWorld() {
  const airports = [harbor, north, east, mesa];
  return {
    id: 'built-in',
    name: 'Built-in world',
    seed: 'built-in',
    airports,
    city: harborCity(),
    wind: { x: 0, y: 0, z: 0 },
    height(x, y) {
      return terrainHeight(x, y, airports);
    },
  };
}

export const builtInWorld = createBuiltInWorld();
