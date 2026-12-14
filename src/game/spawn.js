import { fromAxisAngle, multiply } from '../math/quat.js';
import { createState } from '../sim/state.js';
import { nedToBody } from '../sim/frames.js';
import { trim } from '../sim/trim.js';

function runwayOf(world, options = {}) {
  if (options.runway) return options.runway;
  if (options.airport) return options.airport.runways[0];
  return world.airports[0].runways[0];
}

export function parkedOnRunway(aircraft, world, options = {}) {
  const runway = runwayOf(world, options);
  const heading = (options.heading ?? runway.heading) * Math.PI / 180;
  const along = options.along ?? 40;
  const frame = {
    x: Math.cos(heading),
    y: Math.sin(heading),
  };
  const x = runway.threshold.x + frame.x * along;
  const y = runway.threshold.y + frame.y * along;
  const terrain = world.height(x, y);
  const gearZ = aircraft.gear?.left?.z ?? 1.28;
  const altitude = terrain + gearZ - 0.04;
  const attitude = fromAxisAngle({ x: 0, y: 0, z: 1 }, heading);
  return createState({
    position: { x, y, z: -altitude },
    velocity: { x: 0, y: 0, z: 0 },
    attitude,
    mass: aircraft.mass,
    inertia: { ...aircraft.inertia },
    aircraft,
    engineSpool: 0,
    brakes: 1,
    controls: {
      elevator: 0,
      thrust: 0,
      flaps: options.flaps ?? 'clean',
      gearDown: true,
      aileron: 0,
      rudder: 0,
      brakes: 1,
    },
  });
}

export function airborneTrimmed(aircraft, world, options = {}) {
  const runway = runwayOf(world, options);
  const speed = options.speed ?? aircraft.cruiseSpeed;
  const altitude = options.altitude ?? aircraft.cruiseAltitude;
  const flaps = options.flaps ?? 'clean';
  const trimmed = trim(aircraft, speed, altitude, flaps);
  const heading = (options.heading ?? runway.heading) * Math.PI / 180;
  const attitude = multiply(
    fromAxisAngle({ x: 0, y: 0, z: 1 }, heading),
    fromAxisAngle({ x: 0, y: 1, z: 0 }, trimmed.alpha),
  );
  const along = options.along ?? 0;
  const position = {
    x: runway.threshold.x + Math.cos(heading) * along,
    y: runway.threshold.y + Math.sin(heading) * along,
    z: -altitude,
  };
  return {
    trimmed,
    state: createState({
      ...trimmed.state,
      position,
      attitude,
      velocity: nedToBody(attitude, {
        x: Math.cos(heading) * speed,
        y: Math.sin(heading) * speed,
        z: 0,
      }),
      aircraft,
      engineSpool: trimmed.thrust,
    }),
  };
}

export function approachState(aircraft, world, options = {}) {
  const runway = runwayOf(world, options);
  const heading = runway.heading * Math.PI / 180;
  const speed = options.speed ?? 32.1;
  const height = options.height ?? 42;
  const distance = options.distance ?? 520;
  const descent = options.descent ?? 3.05;
  const flaps = options.flaps ?? 'landing';
  const terrain = world.height(runway.threshold.x, runway.threshold.y);
  const trimmed = trim(aircraft, speed, terrain + height, flaps);
  const dir = { x: Math.cos(heading), y: Math.sin(heading) };
  const x = runway.threshold.x - dir.x * distance + (options.offset ?? 0) * -Math.sin(heading);
  const y = runway.threshold.y - dir.y * distance + (options.offset ?? 0) * Math.cos(heading);
  const pitch = trimmed.alpha;
  const attitude = multiply(
    fromAxisAngle({ x: 0, y: 0, z: 1 }, heading),
    fromAxisAngle({ x: 0, y: 1, z: 0 }, pitch),
  );
  const velocityNed = {
    x: Math.cos(heading) * speed,
    y: Math.sin(heading) * speed,
    z: descent,
  };
  return {
    trimmed,
    state: createState({
      ...trimmed.state,
      position: { x, y, z: -(terrain + height) },
      velocity: nedToBody(attitude, velocityNed),
      attitude,
      aircraft,
    }),
  };
}
