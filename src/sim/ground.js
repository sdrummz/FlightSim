import { fidelityOf } from './fidelity.js';
import { bodyToNed, headingOf, nedToBody } from './frames.js';
const GRAVITY = 9.80665;

// Three wheels, positions in body axes. Each wheel is a vertical
// spring-damper against the terrain height. Forces are applied at the wheel.

const TARGET_COMPRESSION = 0.075;
const MAX_TRAVEL = 0.24;
const ROLLING = 0.03;
const BRAKE = 0.55;
const LATERAL = 0.9;
const MAX_STEER = 22 * Math.PI / 180;

export function gearGeometry(aircraft) {
  if (aircraft.gear) return aircraft.gear;
  return {
    nose: { x: 1.35, y: 0, z: 1.28 },
    left: { x: -0.55, y: -1.2, z: 1.28 },
    right: { x: -0.55, y: 1.2, z: 1.28 },
  };
}

function stiffness(aircraft) {
  const weight = aircraft.mass * GRAVITY;
  const gear = gearGeometry(aircraft);
  const noseArm = Math.abs(gear.nose.x);
  const mainArm = Math.abs(gear.left.x);
  const noseLoad = weight * mainArm / (noseArm + mainArm);
  const mainLoad = (weight - noseLoad) / 2;
  return {
    nose: noseLoad / TARGET_COMPRESSION,
    main: mainLoad / TARGET_COMPRESSION,
    noseMass: noseLoad / GRAVITY,
    mainMass: mainLoad / GRAVITY,
  };
}

function pointVelocityBody(state, point) {
  const { omega, velocity } = state;
  return {
    x: velocity.x + omega.y * point.z - omega.z * point.y,
    y: velocity.y + omega.z * point.x - omega.x * point.z,
    z: velocity.z + omega.x * point.y - omega.y * point.x,
  };
}

function addBodyForce(force, moment, point, bodyForce) {
  force.x += bodyForce.x;
  force.y += bodyForce.y;
  force.z += bodyForce.z;
  moment.x += point.y * bodyForce.z - point.z * bodyForce.y;
  moment.y += point.z * bodyForce.x - point.x * bodyForce.z;
  moment.z += point.x * bodyForce.y - point.y * bodyForce.x;
}

function wheelSample(state, world, point, kind, springs) {
  const offset = bodyToNed(state.attitude, point);
  const north = state.position.x + offset.x;
  const east = state.position.y + offset.y;
  const contactAltitude = -(state.position.z + offset.z);
  const terrain = world.height(north, east);
  const compression = terrain - contactAltitude;
  const velocityNed = bodyToNed(state.attitude, pointVelocityBody(state, point));
  const compressionRate = velocityNed.z;
  const k = kind === 'nose' ? springs.nose : springs.main;
  const mass = kind === 'nose' ? springs.noseMass : springs.mainMass;
  const damping = 0.9 * 2 * Math.sqrt(k * mass);
  let normal = 0;
  if (compression > 0) {
    normal = k * compression + damping * compressionRate;
    if (compression > MAX_TRAVEL) normal += (compression - MAX_TRAVEL) * k * 8;
    if (normal < 0) normal = 0;
  }
  return {
    kind,
    point,
    north,
    east,
    compression: Math.max(0, compression),
    normal,
    velocityNed,
    terrain,
    contactAltitude,
  };
}

export function gearForces(state, aircraft, inputs = {}, world = null) {
  const force = { x: 0, y: 0, z: 0 };
  const moment = { x: 0, y: 0, z: 0 };
  const wheels = [];
  if (!world?.height || !aircraft) {
    return { force, moment, wheels, normal: 0, weightOnWheels: false, compression: 0 };
  }

  const geometry = gearGeometry(aircraft);
  const springs = stiffness(aircraft);
  const gearScale = fidelityOf(inputs, state).gearScale ?? 1;
  springs.nose *= gearScale;
  springs.main *= gearScale;
  const brakes = Math.max(0, Math.min(1, inputs.brakes ?? state.controls?.brakes ?? 0));
  const rudder = inputs.rudder ?? state.controls?.rudder ?? 0;
  const heading = headingOf(state.attitude);
  const samples = [
    wheelSample(state, world, geometry.nose, 'nose', springs),
    wheelSample(state, world, geometry.left, 'left', springs),
    wheelSample(state, world, geometry.right, 'right', springs),
  ];

  const speed = Math.hypot(state.velocity.x, state.velocity.y, state.velocity.z);
  const steerFade = speed < 22 ? 1 : Math.max(0, 1 - (speed - 22) / 18);
  const steer = rudder * MAX_STEER * steerFade;
  const wheelMass = aircraft.mass / 3;
  const dt = 1 / 120;

  for (const wheel of samples) {
    wheels.push(wheel);
    if (wheel.normal <= 0) continue;

    const wheelHeading = heading + (wheel.kind === 'nose' ? steer : 0);
    const forward = { x: Math.cos(wheelHeading), y: Math.sin(wheelHeading) };
    const right = { x: -Math.sin(wheelHeading), y: Math.cos(wheelHeading) };
    const vLong = wheel.velocityNed.x * forward.x + wheel.velocityNed.y * forward.y;
    const vLat = wheel.velocityNed.x * right.x + wheel.velocityNed.y * right.y;

    const brake = wheel.kind === 'nose' ? 0 : brakes;
    const longLimit = (ROLLING + brake * BRAKE) * wheel.normal;
    const longStop = wheelMass * Math.abs(vLong) / dt;
    const longMag = Math.min(longLimit, longStop);
    const longForce = vLong === 0 ? 0 : -Math.sign(vLong) * longMag;

    const latLimit = LATERAL * wheel.normal;
    const latStop = wheelMass * Math.abs(vLat) / dt;
    const latMag = Math.min(latLimit, latStop);
    const latForce = vLat === 0 ? 0 : -Math.sign(vLat) * latMag;

    const nedForce = {
      x: forward.x * longForce + right.x * latForce,
      y: forward.y * longForce + right.y * latForce,
      z: -wheel.normal,
    };
    addBodyForce(force, moment, wheel.point, nedToBody(state.attitude, nedForce));
    wheel.longForce = longForce;
    wheel.latForce = latForce;
  }

  const normal = wheels.reduce((sum, wheel) => sum + wheel.normal, 0);
  const weight = aircraft.mass * GRAVITY;
  const compression = wheels.reduce((sum, wheel) => sum + wheel.compression, 0) / wheels.length;
  return {
    force,
    moment,
    wheels,
    normal,
    weightOnWheels: normal > 0.04 * weight,
    compression,
  };
}

export function wingTips(aircraft) {
  const half = aircraft.wingSpan / 2;
  const z = aircraft.wingTipZ ?? -0.65;
  return [
    { x: 0.1, y: -half, z },
    { x: 0.1, y: half, z },
  ];
}

export function wingStrike(state, aircraft, world) {
  if (!world?.height) return false;
  for (const tip of wingTips(aircraft)) {
    const offset = bodyToNed(state.attitude, tip);
    const altitude = -(state.position.z + offset.z);
    const terrain = world.height(state.position.x + offset.x, state.position.y + offset.y);
    if (altitude <= terrain + 0.02) return true;
  }
  return false;
}

export function gearLimitMetersPerSecond(fidelity = 'normal') {
  const feetPerMinute = fidelity === 'arcade' ? 1600 : fidelity === 'realistic' ? 800 : 1200;
  return feetPerMinute / 196.850394;
}

export function envelopeEvent(loadFactor, airspeed, aircraft, fidelity = 'normal') {
  if (!aircraft) return null;
  const mode = fidelityOf({ fidelity });
  if (mode.overspeedCrash && aircraft.vne && airspeed > aircraft.vne) return 'overspeed';
  if (mode.overstress && !aircraft.ignoreG && aircraft.gLimit && loadFactor > aircraft.gLimit) {
    return 'overstress';
  }
  return null;
}

export { TARGET_COMPRESSION, MAX_TRAVEL };
