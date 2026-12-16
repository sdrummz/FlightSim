import { nedToRender } from './origin.js';

// Camera kick, flash, and dust for a ground impact. Age is seconds
// since the hit. The values decay on their own; nothing here steps physics.

export function crashShake(age) {
  if (!(age >= 0)) return { x: 0, y: 0, z: 0 };
  const decay = Math.exp(-age * 3.1);
  const hit = Math.exp(-age * 18);
  return {
    x: (Math.sin(age * 61) * 0.28 + Math.sin(age * 23) * 0.12) * decay,
    y: (Math.sin(age * 47 + 1.2) * 0.2) * decay,
    z: (-0.62 * hit + Math.sin(age * 37) * 0.08) * decay,
  };
}

export function crashFlash(age) {
  if (!(age >= 0)) return 0;
  if (age < 0.05) return (age / 0.05) * 0.85;
  return 0.85 * Math.exp(-(age - 0.05) * 2.4);
}

export function dustBurst(age) {
  const life = 2.2;
  if (!(age >= 0) || age > life) return [];
  const fade = 1 - age / life;
  const grow = 1 - Math.exp(-age * 3.2);
  const puffs = [];
  const count = 8;
  for (let i = 0; i < count; i += 1) {
    const angle = (i / count) * Math.PI * 2 + 0.35;
    const spread = (1.4 + (i % 4) * 0.85) * grow;
    puffs.push({
      dx: Math.cos(angle) * spread,
      dy: Math.sin(angle) * spread * 0.72,
      radius: 1.1 + grow * (2.8 + (i % 3) * 0.8),
      alpha: fade * (0.5 + (i % 3) * 0.08),
      lift: 0.15 + grow * (1.4 + (i % 2) * 1.6),
    });
  }
  return puffs;
}

function pushQuad(values, corners, alpha) {
  const push = (index) => {
    const corner = corners[index];
    values.push(
      corner[0], corner[1], corner[2],
      0, 1, 0,
      alpha, alpha, alpha,
      corner[3], corner[4],
    );
  };
  const tri = (a, b, c) => {
    push(a);
    push(b);
    push(c);
  };
  tri(0, 1, 2);
  tri(0, 2, 3);
}

// Crossed upright cards, plus a flat disc. A flat disc alone is edge-on
// from the chase camera and disappears.
function pushPuff(values, center, radius, alpha) {
  const rise = radius * 0.9;
  pushQuad(values, [
    [center.x - radius, center.y, center.z, 0, 0],
    [center.x + radius, center.y, center.z, 1, 0],
    [center.x + radius, center.y + rise, center.z, 1, 1],
    [center.x - radius, center.y + rise, center.z, 0, 1],
  ], alpha);
  pushQuad(values, [
    [center.x, center.y, center.z - radius, 0, 0],
    [center.x, center.y, center.z + radius, 1, 0],
    [center.x, center.y + rise, center.z + radius, 1, 1],
    [center.x, center.y + rise, center.z - radius, 0, 1],
  ], alpha);
  pushQuad(values, [
    [center.x - radius, center.y + 0.05, center.z - radius, 0, 0],
    [center.x + radius, center.y + 0.05, center.z - radius, 1, 0],
    [center.x + radius, center.y + 0.05, center.z + radius, 1, 1],
    [center.x - radius, center.y + 0.05, center.z + radius, 0, 1],
  ], alpha * 0.65);
}

export function buildDust(world, origin, position, age) {
  const puffs = dustBurst(age);
  const values = [];
  if (!puffs.length || !world?.height || !position) return new Float32Array(values);
  const ground = world.height(position.x, position.y);
  for (const puff of puffs) {
    const center = nedToRender({
      x: position.x + puff.dx,
      y: position.y + puff.dy,
      z: -(ground + puff.lift),
    }, origin);
    pushPuff(values, center, puff.radius, puff.alpha);
  }
  return new Float32Array(values);
}

// Pose is north-east-down, same as the chase camera. The look point
// takes a smaller kick so the horizon jars instead of the world sliding.
export function shakenPose(pose, age) {
  if (!pose?.position || !(age >= 0)) return pose;
  const kick = crashShake(age);
  const look = { x: kick.x * 0.35, y: kick.y * 0.35, z: kick.z * 0.35 };
  return {
    position: {
      x: pose.position.x + kick.x,
      y: pose.position.y + kick.y,
      z: pose.position.z + kick.z,
    },
    look: {
      x: pose.look.x + look.x,
      y: pose.look.y + look.y,
      z: pose.look.z + look.z,
    },
    up: pose.up,
  };
}
