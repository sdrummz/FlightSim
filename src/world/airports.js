// Built-in airport records. Harbor Field is the long, near-sea-level runway
// the earlier phases fly. North Field is far enough away for a cross-country
// and close enough that the trip is a few minutes at trainer cruise.
// A high field and a short runway stay for the later world pass.

const NM = 1852;

export const harbor = {
  id: 'harbor',
  name: 'Harbor Field',
  elevation: 12,
  position: { x: 0, y: 0 },
  padInner: 1100,
  padOuter: 1600,
  runways: [
    {
      id: '18-36',
      name: '36',
      heading: 0,
      length: 1600,
      width: 30,
      surface: 'asphalt',
      threshold: { x: -800, y: 0 },
    },
  ],
};

export const north = {
  id: 'north',
  name: 'North Field',
  elevation: 20,
  position: { x: 8 * NM, y: 0 },
  padInner: 1400,
  padOuter: 2000,
  runways: [
    {
      id: '18-36',
      name: '36',
      heading: 0,
      length: 1200,
      width: 30,
      surface: 'asphalt',
      threshold: { x: 8 * NM - 600, y: 0 },
    },
  ],
};

export function findAirport(world, id) {
  return world?.airports?.find((airport) => airport.id === id) ?? null;
}

// The runway whose centerline is closest to the airplane. A landing report
// uses that runway, so a cross-country arrival is scored on the field you
// actually reached.
export function nearestRunway(world, position) {
  let best = null;
  let bestDistance = Infinity;
  for (const airport of world?.airports ?? []) {
    for (const runway of airport.runways) {
      const heading = runway.heading * Math.PI / 180;
      const dx = position.x - runway.threshold.x;
      const dy = position.y - runway.threshold.y;
      const along = dx * Math.cos(heading) + dy * Math.sin(heading);
      const clamped = Math.max(0, Math.min(runway.length, along));
      const px = runway.threshold.x + Math.cos(heading) * clamped;
      const py = runway.threshold.y + Math.sin(heading) * clamped;
      const distance = Math.hypot(position.x - px, position.y - py);
      if (distance < bestDistance) {
        bestDistance = distance;
        best = runway;
      }
    }
  }
  return best;
}
