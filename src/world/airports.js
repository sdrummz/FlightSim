// Built-in airport records. Harbor Field is the long, near-sea-level runway
// the earlier phases fly. North Field is the cross-country destination.
// East Strip is the short runway, and Mesa Field is high enough that a
// realistic takeoff roll is clearly longer. Headings are spread so a north
// wind is a crosswind on East Strip.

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
  position: { x: 6.4 * NM, y: 0 },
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
      threshold: { x: 6.4 * NM - 600, y: 0 },
    },
  ],
};

const eastPosition = { x: 0, y: 4.8 * NM };
const eastHeading = 90 * Math.PI / 180;

export const east = {
  id: 'east',
  name: 'East Strip',
  elevation: 15,
  position: eastPosition,
  padInner: 700,
  padOuter: 1500,
  runways: [
    {
      id: '09-27',
      name: '09',
      heading: 90,
      length: 800,
      width: 30,
      surface: 'asphalt',
      threshold: {
        x: eastPosition.x - Math.cos(eastHeading) * 400,
        y: eastPosition.y - Math.sin(eastHeading) * 400,
      },
    },
  ],
};

const mesaPosition = { x: -8.6 * NM, y: 2.8 * NM };
const mesaHeading = 220 * Math.PI / 180;
const mesaLength = 2400;

export const mesa = {
  id: 'mesa',
  name: 'Mesa Field',
  elevation: 8000 * 0.3048,
  position: mesaPosition,
  padInner: mesaLength / 2 + 250,
  padOuter: mesaLength / 2 + 250 + 3500,
  runways: [
    {
      id: '04-22',
      name: '22',
      heading: 220,
      length: mesaLength,
      width: 30,
      surface: 'asphalt',
      threshold: {
        x: mesaPosition.x - Math.cos(mesaHeading) * mesaLength / 2,
        y: mesaPosition.y - Math.sin(mesaHeading) * mesaLength / 2,
      },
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
