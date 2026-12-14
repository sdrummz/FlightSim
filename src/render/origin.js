// Render origin stays near the aircraft. Positions are uploaded as
// float32 offsets from this double-precision origin, and the origin
// recenters when the aircraft is far from it.

export const REBASE_DISTANCE = 1500;

export function createOrigin(position = { x: 0, y: 0, z: 0 }) {
  return { x: position.x, y: position.y, z: position.z };
}

export function relativeNed(position, origin) {
  return {
    x: position.x - origin.x,
    y: position.y - origin.y,
    z: position.z - origin.z,
  };
}

export function rebaseOrigin(origin, position, limit = REBASE_DISTANCE) {
  const delta = relativeNed(position, origin);
  if (Math.hypot(delta.x, delta.y, delta.z) > limit) {
    return createOrigin(position);
  }
  return origin;
}

// NED to render space: x east, y up, z south, so north is -Z.
export function nedToRender(position, origin) {
  const relative = relativeNed(position, origin);
  return {
    x: relative.y,
    y: -relative.z,
    z: -relative.x,
  };
}

export function nedDirectionToRender(direction) {
  return {
    x: direction.y,
    y: -direction.z,
    z: -direction.x,
  };
}
