import { nearestRunway } from '../world/airports.js';
import { atmosphere } from '../sim/atmosphere.js';
import { altitudeOf, headingOf, bodyToNed } from '../sim/frames.js';
import { envelopeEvent, gearForces, gearLimitMetersPerSecond, wingStrike } from '../sim/ground.js';
import { GRAVITY } from '../sim/eom.js';

const KNOT = 0.514444;

export function landingStallSpeed(aircraft, density) {
  const clMax = aircraft.clMax + (aircraft.flaps?.landing?.cl ?? 0);
  const weight = aircraft.mass * GRAVITY;
  return Math.sqrt((2 * weight) / (density * aircraft.wingArea * clMax));
}

function wrapDegrees(degrees) {
  let value = degrees;
  while (value > 180) value -= 360;
  while (value < -180) value += 360;
  return value;
}

export function runwayFrame(runway) {
  const heading = runway.heading * Math.PI / 180;
  return {
    heading,
    dir: { x: Math.cos(heading), y: Math.sin(heading) },
    right: { x: -Math.sin(heading), y: Math.cos(heading) },
  };
}

export function landingReport(state, aircraft, runway, previous) {
  const frame = runwayFrame(runway);
  const dx = state.position.x - runway.threshold.x;
  const dy = state.position.y - runway.threshold.y;
  const along = dx * frame.dir.x + dy * frame.dir.y;
  const offset = dx * frame.right.x + dy * frame.right.y;
  const headingError = wrapDegrees((headingOf(state.attitude) - frame.heading) * 180 / Math.PI);
  const downSpeed = bodyToNed(previous.attitude, previous.velocity).z;
  const density = atmosphere(altitudeOf(state.position)).density;
  const stall = landingStallSpeed(aircraft, density);
  const speed = Math.hypot(previous.velocity.x, previous.velocity.y, previous.velocity.z);
  const reference = 1.3 * stall;
  return {
    centerlineOffset: offset,
    headingError,
    descentRate: downSpeed,
    descentRateFpm: downSpeed * 196.850394,
    airspeed: speed,
    referenceSpeed: reference,
    speedRatio: speed / reference,
    stallSpeed: stall,
    nosewheelFirst: Boolean(previous.nosewheelFirst),
    runwayRemaining: runway.length - along,
    along,
  };
}

export function observeGround(previous, next, inputs, world) {
  const aircraft = inputs.aircraft ?? next.aircraft;
  if (!world?.height || !aircraft) return next;

  const gear = gearForces(next, aircraft, inputs, world);
  const weight = aircraft.mass * GRAVITY;
  const observed = {
    ...next,
    gearNormal: gear.normal,
    weightOnWheels: gear.weightOnWheels,
    gearCompression: gear.compression,
    gearWheels: gear.wheels.map((wheel) => ({
      kind: wheel.kind,
      normal: wheel.normal,
      compression: wheel.compression,
    })),
    wasAirborne: Boolean(previous.wasAirborne) || (!gear.weightOnWheels && altitudeOf(next.position) > world.height(next.position.x, next.position.y) + 2),
    nosewheelFirst: Boolean(previous.nosewheelFirst),
    gearTouched: Boolean(previous.gearTouched),
    landingReport: previous.landingReport ?? null,
    crashed: Boolean(previous.crashed),
    crashReason: previous.crashReason ?? null,
    liftoff: Boolean(previous.liftoff),
    hasBeenOnWheels: Boolean(previous.hasBeenOnWheels) || gear.weightOnWheels,
  };

  if (observed.crashed) return observed;

  const speed = Math.hypot(next.velocity.x, next.velocity.y, next.velocity.z);
  const envelope = envelopeEvent(next.loadFactor, speed, aircraft, inputs.fidelity ?? next.fidelity ?? 'normal');
  if (envelope === 'overspeed' || envelope === 'overstress') {
    observed.crashed = true;
    observed.crashReason = envelope;
    return observed;
  }
  observed.overspeed = Boolean(aircraft.vne && speed > aircraft.vne);

  if (wingStrike(next, aircraft, world)) {
    observed.crashed = true;
    observed.crashReason = 'wing strike';
    return observed;
  }

  const nose = gear.wheels.find((wheel) => wheel.kind === 'nose');
  const mains = gear.wheels.filter((wheel) => wheel.kind !== 'nose');
  const mainContact = mains.some((wheel) => wheel.normal > 0.02 * weight);
  const noseContact = nose && nose.normal > 0.02 * weight;
  const arriving = Boolean(previous.wasAirborne) && !previous.landingReport;
  const anyContact = mainContact || noseContact;

  if (arriving && anyContact && !previous.gearTouched) {
    observed.gearTouched = true;
    const downSpeed = bodyToNed(previous.attitude, previous.velocity).z;
    const limit = gearLimitMetersPerSecond(inputs.fidelity ?? next.fidelity ?? 'normal');
    if (downSpeed > limit) {
      observed.crashed = true;
      observed.crashReason = 'descent rate';
    }
    if (noseContact && !mainContact) observed.nosewheelFirst = true;
  }

  if (arriving && mainContact && !previous.landingReport) {
    const runway = nearestRunway(world, next.position);
    if (runway) {
      observed.landingReport = landingReport(
        next,
        aircraft,
        runway,
        { ...previous, nosewheelFirst: observed.nosewheelFirst },
      );
    }
    observed.wasAirborne = false;
    observed.gearTouched = false;
  }

  if (previous.hasBeenOnWheels && previous.weightOnWheels && !gear.weightOnWheels) {
    observed.liftoff = true;
  }

  return observed;
}
