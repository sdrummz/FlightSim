import { east, harbor, mesa, north } from './airports.js';

// Terrain height is a pure function of north and east, in meters.
// A few summed hills are blended flat inside the airport pad so the runway is level.

function hills(x, y) {
  return 22 * Math.sin(x / 900) * Math.cos(y / 1100)
    + 9 * Math.sin(x / 340 + 1.3) * Math.sin(y / 470)
    + 5 * Math.sin((x + y) / 180);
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
    wind: { x: 0, y: 0, z: 0 },
    height(x, y) {
      return terrainHeight(x, y, airports);
    },
  };
}

export const builtInWorld = createBuiltInWorld();
