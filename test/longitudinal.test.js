import assert from 'node:assert/strict';
import test from 'node:test';
import { trainer } from '../src/aircraft/trainer.js';
import { FIXED_DT } from '../src/loop.js';
import { bodyForceFromLiftDrag, longitudinalForces } from '../src/sim/aero.js';
import { deriv, GRAVITY } from '../src/sim/eom.js';
import { altitudeOf, bodyToNed, pitchOf } from '../src/sim/frames.js';
import { step } from '../src/sim/integrate.js';
import { pistonThrust } from '../src/sim/propulsion.js';
import { createState } from '../src/sim/state.js';
import { trim } from '../src/sim/trim.js';
import { TRIM_STEP } from '../src/input/keyboard.js';

const KNOT = 0.514444;

function airspeed(state) {
  return Math.hypot(state.velocity.x, state.velocity.y, state.velocity.z);
}

function verticalSpeed(state) {
  return -bodyToNed(state.attitude, state.velocity).z;
}

function fly(state, seconds, inputs) {
  const count = Math.round(seconds / FIXED_DT);
  let next = state;
  for (let i = 0; i < count; i += 1) next = step(next, FIXED_DT, inputs);
  return next;
}

function cruiseTrim() {
  return trim(trainer, trainer.cruiseSpeed, trainer.cruiseAltitude);
}

test('force direction at zero angle of attack is X = -D and Z = -L', () => {
  const state = createState({
    position: { x: 0, y: 0, z: -100 },
    velocity: { x: 50, y: 0, z: 0 },
    mass: trainer.mass,
    inertia: trainer.inertia,
    aircraft: trainer,
  });
  const forces = longitudinalForces(state, trainer, { elevator: 0, thrust: 0 });
  assert.ok(Math.abs(forces.alpha) < 1e-12);
  assert.ok(Math.abs(forces.aero.x + forces.drag) < 1e-9);
  assert.ok(Math.abs(forces.aero.z + forces.lift) < 1e-9);
  assert.equal(forces.aero.y, 0);

  const mapped = bodyForceFromLiftDrag(forces.lift, forces.drag, 0);
  assert.ok(Math.abs(mapped.x + forces.drag) < 1e-12);
  assert.ok(Math.abs(mapped.z + forces.lift) < 1e-12);
});

test('positive elevator raises the nose from trim', () => {
  const trimmed = cruiseTrim();
  const inputs = {
    aircraft: trainer,
    elevator: trimmed.elevator + 0.2,
    thrust: trimmed.thrust,
    flaps: 'clean',
  };
  const next = fly(trimmed.state, 0.4, inputs);
  assert.ok(pitchOf(next.attitude) > trimmed.pitch);
  assert.ok(next.omega.y > 0);
});

test('detent zero and idle thrust are zero', () => {
  assert.equal(pistonThrust(trainer, 0, 40, 1.225), 0);
  const state = createState({
    velocity: { x: 40, y: 0, z: 0 },
    mass: trainer.mass,
    aircraft: trainer,
  });
  const idle = longitudinalForces(state, trainer, { thrust: 0, elevator: 0 });
  const byDetent = longitudinalForces(state, trainer, { detent: 0, elevator: 0 });
  assert.equal(idle.thrust, 0);
  assert.equal(byDetent.thrust, 0);
});

test('the trainer holds a trimmed cruise within about 5 percent', () => {
  const trimmed = cruiseTrim();
  assert.ok(Math.abs(trimmed.residual) < 1);
  assert.ok(Math.abs(trimmed.moment) < 1e-8);
  assert.ok(trimmed.alpha > 1 * Math.PI / 180);
  assert.ok(trimmed.alpha < 6 * Math.PI / 180);
  assert.ok(trimmed.detent >= 0 && trimmed.detent <= 10);

  const inputs = {
    aircraft: trainer,
    elevator: trimmed.elevator,
    thrust: trimmed.thrust,
    flaps: 'clean',
  };
  let state = trimmed.state;
  let maxSpeedError = 0;
  let maxPitchError = 0;
  const steps = Math.round(30 / FIXED_DT);
  for (let i = 0; i < steps; i += 1) {
    state = step(state, FIXED_DT, inputs);
    maxSpeedError = Math.max(maxSpeedError, Math.abs(airspeed(state) - trainer.cruiseSpeed));
    maxPitchError = Math.max(maxPitchError, Math.abs(pitchOf(state.attitude) - trimmed.pitch));
  }
  assert.ok(maxSpeedError / trainer.cruiseSpeed < 0.05, `speed error ${maxSpeedError}`);
  assert.ok(maxPitchError < 1 * Math.PI / 180, `pitch drifted ${maxPitchError}`);
  assert.ok(Math.abs(altitudeOf(state.position) - trainer.cruiseAltitude) < 5);
});

test('one trim click stays near a level cruise', () => {
  const trimmed = cruiseTrim();
  const start = altitudeOf(trimmed.state.position);
  const nudged = fly(trimmed.state, 8, {
    aircraft: trainer,
    elevator: trimmed.elevator + TRIM_STEP,
    detent: trimmed.detent,
    flaps: 'clean',
    gearDown: true,
  });
  const climbed = altitudeOf(nudged.position) - start;
  assert.ok(Math.abs(climbed) < 45, `trim step ${TRIM_STEP} climbed ${climbed}`);
});

test('idle from cruise descends', () => {
  const trimmed = cruiseTrim();
  const startAltitude = altitudeOf(trimmed.state.position);
  const idle = fly(trimmed.state, 8, {
    aircraft: trainer,
    elevator: trimmed.elevator,
    thrust: 0,
    flaps: 'clean',
  });
  assert.ok(altitudeOf(idle.position) < startAltitude - 5);
  assert.ok(verticalSpeed(idle) < 0);
});

test('a pitch pulse returns toward the trim attitude', () => {
  const trimmed = cruiseTrim();
  const cruise = {
    aircraft: trainer,
    elevator: trimmed.elevator,
    thrust: trimmed.thrust,
    flaps: 'clean',
  };
  let state = trimmed.state;
  let peakError = 0;
  for (let i = 0; i < Math.round(0.6 / FIXED_DT); i += 1) {
    state = step(state, FIXED_DT, { ...cruise, elevator: trimmed.elevator + 0.25 });
    peakError = Math.max(peakError, Math.abs(pitchOf(state.attitude) - trimmed.pitch));
  }
  assert.ok(peakError > 2 * Math.PI / 180, 'pulse moves the nose');

  let closest = peakError;
  for (let i = 0; i < Math.round(8 / FIXED_DT); i += 1) {
    state = step(state, FIXED_DT, cruise);
    closest = Math.min(closest, Math.abs(pitchOf(state.attitude) - trimmed.pitch));
  }
  assert.ok(closest < peakError * 0.35, `closest pitch error ${closest}, peak ${peakError}`);
  assert.ok(closest < 3 * Math.PI / 180, `did not return near trim: ${closest}`);
});

test('stall speed in a slow level deceleration is within about 3 knots', () => {
  const altitude = 30;
  const start = trim(trainer, 38, altitude);
  let state = start.state;
  let thrust = start.thrust;
  let elevator = start.elevator;
  let stallKnots = null;
  const steps = Math.round(90 / FIXED_DT);

  for (let i = 0; i < steps; i += 1) {
    thrust = Math.max(0, thrust - 0.012 * FIXED_DT);
    const vertical = verticalSpeed(state);
    const altitudeError = altitude - altitudeOf(state.position);
    const desired = start.elevator
      + 0.012 * altitudeError
      + 0.05 * (0 - vertical)
      - 0.15 * state.omega.y;
    elevator += Math.max(-1.2 * FIXED_DT, Math.min(1.2 * FIXED_DT, desired - elevator));
    elevator = Math.max(-0.4, Math.min(0.85, elevator));
    const inputs = { aircraft: trainer, elevator, thrust, flaps: 'clean' };
    const forces = longitudinalForces(state, trainer, inputs);
    state = step(state, FIXED_DT, inputs);
    if (forces.alpha >= trainer.alphaStall && Math.abs(vertical) < 3) {
      stallKnots = airspeed(state) / KNOT;
      break;
    }
  }

  assert.ok(stallKnots != null, 'the deceleration reached the stall');
  assert.ok(Math.abs(stallKnots - 53) <= 3, `stall speed ${stallKnots} kt`);
});

test('phugoid period is in the neighborhood of pi sqrt(2) V / g', () => {
  const trimmed = cruiseTrim();
  const inputs = {
    aircraft: trainer,
    elevator: trimmed.elevator,
    thrust: trimmed.thrust,
    flaps: 'clean',
  };
  let state = {
    ...trimmed.state,
    velocity: {
      x: trimmed.state.velocity.x * 1.06,
      y: 0,
      z: trimmed.state.velocity.z * 1.06,
    },
  };
  const samples = [];
  const steps = Math.round(120 / FIXED_DT);
  for (let i = 0; i < steps; i += 1) {
    state = step(state, FIXED_DT, inputs);
    if (i % 4 === 0) samples.push({ t: i * FIXED_DT, v: airspeed(state) });
  }
  const peaks = [];
  for (let i = 3; i < samples.length - 3; i += 1) {
    const value = samples[i].v;
    if (
      value > samples[i - 1].v
      && value >= samples[i + 1].v
      && value > samples[i - 3].v
    ) peaks.push(samples[i].t);
  }
  assert.ok(peaks.length >= 3, `phugoid peaks ${peaks.length}`);
  const periods = [];
  for (let i = 1; i < peaks.length; i += 1) periods.push(peaks[i] - peaks[i - 1]);
  const period = periods.reduce((sum, value) => sum + value, 0) / periods.length;
  const expected = Math.PI * Math.SQRT2 * trainer.cruiseSpeed / GRAVITY;
  const ratio = period / expected;
  assert.ok(ratio > 0.7 && ratio < 1.35, `phugoid period ${period}, expected ${expected}`);
});

test('aerodynamic derivative does not mutate the flight state', () => {
  const trimmed = cruiseTrim();
  const before = JSON.stringify(trimmed.state);
  deriv(trimmed.state, {
    aircraft: trainer,
    elevator: trimmed.elevator,
    thrust: trimmed.thrust,
  });
  assert.equal(JSON.stringify(trimmed.state), before);
});
