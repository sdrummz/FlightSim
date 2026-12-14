// Built-in airport records. Phase 5 uses the long, near-sea-level field.
// Other airports can join this same record shape later.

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
