import { nedToBody } from './frames.js';

// Wind is the direction it comes from, and a speed in knots.
// The flight model wants the air-mass velocity in north-east-down, m/s.
// A wind from the north moves the air south, so its north component is negative.

export const KNOT = 0.514444;

export function windNed(wind = {}) {
  const knots = Math.max(0, Number(wind.speed) || 0);
  const from = ((Number(wind.fromDeg) || 0) * Math.PI) / 180;
  const speed = knots * KNOT;
  return {
    x: -speed * Math.cos(from),
    y: -speed * Math.sin(from),
    z: 0,
  };
}

export function panelWind(wind = {}) {
  const speed = Math.max(0, Number(wind?.speed) || 0);
  if (speed <= 0) return 'CALM';
  const from = ((Number(wind?.fromDeg) || 0) % 360 + 360) % 360;
  const rounded = Math.round(from) % 360;
  return `${String(rounded).padStart(3, '0')}/${Math.round(speed)}`;
}

export function formatWind(wind = {}) {
  const speed = Math.max(0, Number(wind.speed) || 0);
  if (speed <= 0) return 'Wind calm, 0 kt';
  const from = ((Number(wind.fromDeg) || 0) % 360 + 360) % 360;
  const rounded = Math.round(from) % 360;
  return `Wind from ${String(rounded).padStart(3, '0')}° at ${Math.round(speed)} kt`;
}

export function withWind(world, wind) {
  if (!world) return world;
  return { ...world, wind: windNed(wind) };
}

// Extra yaw into the relative wind while the wheels are on the ground.
// Positive lateral airflow is from the left toward the right, which is
// positive sideslip, and the nose should yaw right to meet it.
export function weathervaneMoment(state, world) {
  const wind = world?.wind;
  if (!wind) return 0;
  const windBody = nedToBody(state.attitude, wind);
  const lateral = state.velocity.y - windBody.y;
  const capped = Math.max(-8, Math.min(8, lateral));
  return 1200 * capped;
}
