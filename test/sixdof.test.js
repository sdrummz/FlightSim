import assert from 'node:assert/strict';
import test from 'node:test';
import { trainer } from '../src/aircraft/trainer.js';
import { FIXED_DT } from '../src/loop.js';
import { longitudinalForces } from '../src/sim/aero.js';
import { cycleFlaps, FLAP_ORDER } from '../src/sim/flaps.js';
import { bankOf, bodyToNed, headingOf, pitchOf } from '../src/sim/frames.js';
import { step } from '../src/sim/integrate.js';
import { trim } from '../src/sim/trim.js';
import { fidelityOf, FIDELITY } from '../src/sim/fidelity.js';

const KNOT = 0.514444;

function airspeed(state) {
  return Math.hypot(state.velocity.x, state.velocity.y, state.velocity.z);
}

function fly(state, seconds, inputs) {
  const count = Math.round(seconds / FIXED_DT);
  let next = state;
  for (let i = 0; i < count; i += 1) next = step(next, FIXED_DT, inputs);
  return next;
}

function cruise() {
  const trimmed = trim(trainer, trainer.cruiseSpeed, trainer.cruiseAltitude);
  const inputs = {
    aircraft: trainer,
    elevator: trimmed.elevator,
    thrust: trimmed.thrust,
    flaps: 'clean',
    aileron: 0,
    rudder: 0,
    fidelity: 'normal',
  };
  return { trimmed, inputs };
}

test('fidelity flags exist and normal is the tuned default', () => {
  assert.equal(FIDELITY.arcade.id, 'arcade');
  assert.equal(FIDELITY.normal.id, 'normal');
  assert.equal(FIDELITY.realistic.id, 'realistic');
  assert.equal(fidelityOf({}).id, 'normal');
  assert.equal(FIDELITY.normal.coordinationAssist, false);
});

test('a right roll command rolls right', () => {
  const { trimmed, inputs } = cruise();
  const next = fly(trimmed.state, 1, { ...inputs, aileron: 0.5 });
  assert.ok(next.omega.x > 0, 'positive roll rate');
  assert.ok(bankOf(next.attitude) > 0, `bank ${bankOf(next.attitude)}`);
});

test('a nose-up command raises the nose', () => {
  const { trimmed, inputs } = cruise();
  const next = fly(trimmed.state, 1, { ...inputs, elevator: trimmed.elevator + 0.3 });
  assert.ok(pitchOf(next.attitude) > trimmed.pitch);
  assert.ok(next.omega.y > -0.2);
});

test('a right rudder command yaws right', () => {
  const { trimmed, inputs } = cruise();
  const next = fly(trimmed.state, 1, { ...inputs, rudder: 0.5 });
  assert.ok(next.omega.z > 0, 'positive yaw rate');
  assert.ok(headingOf(next.attitude) > 0, `heading ${headingOf(next.attitude)}`);
});

test('releasing controls from a sideslip returns toward wings-level', () => {
  const { trimmed, inputs } = cruise();
  let state = {
    ...trimmed.state,
    velocity: { ...trimmed.state.velocity, y: 6 },
  };
  let peakBank = 0;
  const steps = Math.round(8 / FIXED_DT);
  for (let i = 0; i < steps; i += 1) {
    state = step(state, FIXED_DT, inputs);
    peakBank = Math.max(peakBank, Math.abs(bankOf(state.attitude)));
  }
  const finalBank = Math.abs(bankOf(state.attitude));
  const beta = Math.atan2(state.velocity.y, Math.hypot(state.velocity.x, state.velocity.z));
  assert.ok(peakBank > 0.2 * Math.PI / 180, 'sideslip produces a bank');
  assert.ok(finalBank < peakBank, `bank ${finalBank} should fall from ${peakBank}`);
  assert.ok(finalBank < 2 * Math.PI / 180, `bank stayed ${finalBank}`);
  assert.ok(Math.abs(beta) < 1 * Math.PI / 180, `sideslip stayed ${beta}`);
});

test('landing flaps lower the stall speed and pitch the nose with the moment coefficient', () => {
  const { trimmed, inputs } = cruise();
  const before = fly(trimmed.state, 0.15, inputs);
  const after = fly(before, 0.45, { ...inputs, flaps: 'landing' });
  const moment = trainer.flaps.landing.cm;
  assert.ok(moment < 0);
  assert.ok(pitchOf(after.attitude) < pitchOf(before.attitude), 'negative flap moment pitches the nose down');

  const cleanStall = stallSpeed('clean');
  const landingStall = stallSpeed('landing');
  assert.ok(landingStall < cleanStall - 2, `landing ${landingStall} kt, clean ${cleanStall} kt`);
  assert.ok(Math.abs(landingStall - 48) <= 4, `landing stall ${landingStall} kt`);
});

function stallSpeed(flaps) {
  const altitude = 30;
  const start = trim(trainer, 38, altitude, flaps);
  let state = start.state;
  let thrust = start.thrust;
  let elevator = start.elevator;
  const steps = Math.round(90 / FIXED_DT);
  for (let i = 0; i < steps; i += 1) {
    thrust = Math.max(0, thrust - 0.012 * FIXED_DT);
    const vertical = -bodyToNed(state.attitude, state.velocity).z;
    const altitudeError = altitude - (-state.position.z);
    const desired = start.elevator
      + 0.012 * altitudeError
      + 0.05 * (0 - vertical)
      - 0.15 * state.omega.y;
    elevator += Math.max(-1.2 * FIXED_DT, Math.min(1.2 * FIXED_DT, desired - elevator));
    elevator = Math.max(-0.4, Math.min(0.85, elevator));
    const inputs = {
      aircraft: trainer,
      elevator,
      thrust,
      flaps,
      aileron: 0,
      rudder: 0,
    };
    const forces = longitudinalForces(state, trainer, inputs);
    state = step(state, FIXED_DT, inputs);
    if (forces.alpha >= trainer.alphaStall && Math.abs(vertical) < 3) {
      return airspeed(state) / KNOT;
    }
  }
  return null;
}

test('the trim solver finds a landing-configuration trim', () => {
  const landing = trim(trainer, 34, 400, 'landing');
  assert.equal(landing.flaps, 'landing');
  assert.ok(Math.abs(landing.residual) < 1, `residual ${landing.residual}`);
  assert.ok(Math.abs(landing.moment) < 1e-8, `moment ${landing.moment}`);
  assert.ok(landing.elevator > -1 && landing.elevator < 1);
  assert.ok(landing.thrust > 0 && landing.thrust <= 1);

  const held = fly(landing.state, 8, {
    aircraft: trainer,
    elevator: landing.elevator,
    thrust: landing.thrust,
    flaps: 'landing',
    aileron: 0,
    rudder: 0,
  });
  assert.ok(Math.abs(airspeed(held) - 34) / 34 < 0.08);
  assert.ok(Math.abs(pitchOf(held.attitude) - landing.pitch) < 2 * Math.PI / 180);
});

test('flap cycle order matches the lift increments', () => {
  const { trimmed, inputs } = cruise();
  let flaps = 'clean';
  const seen = [flaps];
  const lifts = [];
  const expected = ['clean', 'takeoff', 'landing', 'clean'];

  for (let i = 0; i < 4; i += 1) {
    const forces = longitudinalForces(trimmed.state, trainer, { ...inputs, flaps });
    lifts.push(forces.cl);
    if (i < 3) {
      flaps = cycleFlaps(flaps);
      seen.push(flaps);
    }
  }

  assert.deepEqual(seen, expected);
  assert.deepEqual(FLAP_ORDER, ['clean', 'takeoff', 'landing']);
  assert.ok(Math.abs(lifts[1] - lifts[0] - trainer.flaps.takeoff.cl) < 1e-9);
  assert.ok(Math.abs(lifts[2] - lifts[0] - trainer.flaps.landing.cl) < 1e-9);
  assert.ok(lifts[2] > lifts[1] && lifts[1] > lifts[0]);
  assert.ok(Math.abs(lifts[3] - lifts[0]) < 1e-9);
});
