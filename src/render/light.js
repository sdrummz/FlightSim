// One afternoon sun for the whole view. Render space is east, up, south.
// The sun sits west of the field and a little south, low enough that a fuselage
// has a lit side and a shaded side. Mesh shadows use the same vector.

const EAST = -0.829;
const UP = 0.470;
const SOUTH = 0.302;

export const SUN_DIR = { x: EAST, y: UP, z: SOUTH };
