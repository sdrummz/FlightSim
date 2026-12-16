import assert from 'node:assert/strict';
import test from 'node:test';
import { complex } from '../src/aircraft/complex.js';
import { jet } from '../src/aircraft/jet.js';
import { trainer } from '../src/aircraft/trainer.js';
import { airborneTrimmed, approachState, parkedOnRunway } from '../src/game/spawn.js';
import { FIXED_DT } from '../src/loop.js';
import { aircraftPanels } from '../src/render/mesh.js';
import { atmosphere } from '../src/sim/atmosphere.js';
import { liftCoefficient, longitudinalForces, pitchingCoefficient } from '../src/sim/aero.js';
import { deriv } from '../src/sim/eom.js';
import { FIDELITY } from '../src/sim/fidelity.js';
import { altitudeOf, bankOf, bodyToNed, pitchOf } from '../src/sim/frames.js';
import { envelopeEvent, gearLimitMetersPerSecond } from '../src/sim/ground.js';
import { step } from '../src/sim/integrate.js';
import { engineThrust } from '../src/sim/propulsion.js';
import { trim } from '../src/sim/trim.js';
import { builtInWorld } from '../src/world/terrain.js';

const KNOT = 0.514444;
const airplanes = [trainer, complex, jet];

function airspeed(state) {
  return Math.hypot(state.velocity.x, state.velocity.y, state.velocity.z);
}

function verticalSpeed(state) {
  return -bodyToNed(state.attitude, state.velocity).z;
}

function fly(state, seconds, inputs, world = null) {
  const count = Math.round(seconds / FIXED_DT);
  let next = state;
  for (let i = 0; i < count; i += 1) next = step(next, FIXED_DT, inputs, world);
  return next;
}

function holdInputs(aircraft, trimmed, fidelity = 'normal') {
  return {
    aircraft,
    elevator: trimmed.elevator,
    thrust: trimmed.thrust,
    flaps: trimmed.flaps,
    gearDown: trimmed.state.controls.gearDown,
    aileron: 0,
    rudder: 0,
    fidelity,
  };
}

function measuredStall(aircraft, flaps) {
  const altitude = 100;
  const gearDown = flaps !== 'clean' || aircraft.gearFixed === true;
  const target = flaps === 'landing' ? (aircraft.landingStallSpeed ?? 48 * KNOT) : aircraft.stallSpeed;
  const start = trim(aircraft, Math.max(target * 1.4, 40), altitude, flaps, gearDown);
  let state = start.state;
  let thrust = start.thrust;
  let elevator = start.elevator;
  let calm = 0;
  for (let i = 0; i < Math.round(100 / FIXED_DT); i += 1) {
    thrust = Math.max(0, thrust - 0.01 * FIXED_DT);
    const vs = verticalSpeed(state);
    const altitudeError = altitude - altitudeOf(state.position);
    const desired = start.elevator + 0.004 * altitudeError + 0.02 * (0 - vs) - 0.22 * state.omega.y;
    elevator += Math.max(-0.7 * FIXED_DT, Math.min(0.7 * FIXED_DT, desired - elevator));
    elevator = Math.max(-0.25, Math.min(0.55, elevator));
    const inputs = { aircraft, elevator, thrust, flaps, gearDown, fidelity: 'normal' };
    const before = airspeed(state);
    const forces = longitudinalForces(state, aircraft, inputs);
    const crossed = forces.alpha >= aircraft.alphaStall;
    state = step(state, FIXED_DT, inputs);
    if (Math.abs(vs) < 3.5 && Math.abs(altitudeError) < 25) calm += 1;
    else calm = Math.max(0, calm - 2);
    if (crossed && calm > 20) return before;
  }
  return null;
}

function groundRoll(aircraft) {
  let state = parkedOnRunway(aircraft, builtInWorld);
  const base = {
    aircraft,
    thrust: 0,
    brakes: 1,
    elevator: 0,
    flaps: 'clean',
    gearDown: true,
    aileron: 0,
    rudder: 0,
    fidelity: 'normal',
  };
  state = fly(state, 1.2, base, builtInWorld);
  const origin = { x: state.position.x, y: state.position.y };
  const rest = altitudeOf(state.position);
  const rotate = aircraft.stallSpeed * 1.15;
  for (let i = 0; i < 120 * 80; i += 1) {
    const speed = airspeed(state);
    const pitch = pitchOf(state.attitude);
    const elevator = speed > rotate && pitch < 10 * Math.PI / 180 ? 0.55 : speed > rotate ? 0.1 : 0;
    state = step(state, FIXED_DT, { ...base, thrust: 1, brakes: 0, elevator }, builtInWorld);
    if (state.crashed) return { crashed: state.crashReason };
    if (state.liftoff && !state.weightOnWheels && altitudeOf(state.position) > rest + 0.8) {
      return { roll: Math.hypot(state.position.x - origin.x, state.position.y - origin.y) };
    }
  }
  return { timeout: true };
}

test('each airplane holds its cruise trim, and the stall speeds match the targets', () => {
  const targets = {
    trainer: { clean: 53, landing: 48 },
    complex: { clean: 62, landing: 55 },
    jet: { clean: 95, landing: 85 },
  };
  for (const aircraft of airplanes) {
    const trimmed = trim(aircraft, aircraft.cruiseSpeed, aircraft.cruiseAltitude);
    assert.ok(Math.abs(trimmed.alpha) < 6 * Math.PI / 180, aircraft.id);
    assert.ok(trimmed.thrust < 1, `${aircraft.id} cruise thrust ${trimmed.thrust}`);
    assert.ok(Math.abs(trimmed.moment) < 1e-6, aircraft.id);
    const held = fly(trimmed.state, 15, holdInputs(aircraft, trimmed));
    const speedError = Math.abs(airspeed(held) - aircraft.cruiseSpeed) / aircraft.cruiseSpeed;
    assert.ok(speedError < 0.05, `${aircraft.id} speed error ${speedError}`);
    assert.ok(Math.abs(pitchOf(held.attitude) - trimmed.pitch) < 2 * Math.PI / 180, aircraft.id);

    const clean = measuredStall(aircraft, 'clean') / KNOT;
    const landing = measuredStall(aircraft, 'landing') / KNOT;
    assert.ok(Math.abs(clean - targets[aircraft.id].clean) < 3, `${aircraft.id} clean ${clean}`);
    assert.ok(Math.abs(landing - targets[aircraft.id].landing) < 3, `${aircraft.id} landing ${landing}`);
    assert.ok(landing < clean, aircraft.id);
  }
});

test('positive elevator, aileron, and rudder move each airplane the right way', () => {
  for (const aircraft of airplanes) {
    const trimmed = trim(aircraft, aircraft.stallSpeed * 1.6, 400, 'clean', aircraft.gearFixed === true);
    const base = holdInputs(aircraft, trimmed);
    const pitched = fly(trimmed.state, 0.45, { ...base, elevator: trimmed.elevator + 0.35 });
    assert.ok(pitchOf(pitched.attitude) > trimmed.pitch, aircraft.id);
    const rolled = fly(trimmed.state, 0.45, { ...base, aileron: 0.7 });
    assert.ok(rolled.omega.x > 0.02, `${aircraft.id} roll ${rolled.omega.x}`);
    const yawed = fly(trimmed.state, 0.45, { ...base, rudder: 0.7 });
    assert.ok(yawed.omega.z > 0.01, `${aircraft.id} yaw ${yawed.omega.z}`);
  }
});

test('the same takeoff is a different ground roll in each airplane', () => {
  const rolls = {};
  for (const aircraft of airplanes) {
    const result = groundRoll(aircraft);
    assert.ok(result.roll > 80, `${aircraft.id} ${JSON.stringify(result)}`);
    rolls[aircraft.id] = result.roll;
  }
  assert.ok(rolls.complex > rolls.trainer + 80, JSON.stringify(rolls));
  assert.ok(rolls.jet > rolls.complex + 80, JSON.stringify(rolls));
});

test('realistic prop torque rolls a piston airplane on the ground and leaves the jet alone', () => {
  function settled(aircraft) {
    return fly(parkedOnRunway(aircraft, builtInWorld), 1.2, {
      aircraft,
      thrust: 0,
      brakes: 1,
      elevator: 0,
      fidelity: 'normal',
      gearDown: true,
    }, builtInWorld);
  }

  const trainerState = settled(trainer);
  const realistic = deriv(trainerState, {
    aircraft: trainer, thrust: 1, brakes: 1, elevator: 0, fidelity: 'realistic',
  }, builtInWorld);
  const normal = deriv(trainerState, {
    aircraft: trainer, thrust: 1, brakes: 1, elevator: 0, fidelity: 'normal',
  }, builtInWorld);
  assert.ok(realistic.moment.x < -200, `moment ${realistic.moment.x}`);
  assert.ok(Math.abs(normal.moment.x) < 1, `normal moment ${normal.moment.x}`);

  const rolled = step(trainerState, FIXED_DT, {
    aircraft: trainer, thrust: 1, brakes: 1, elevator: 0, fidelity: 'realistic', gearDown: true,
  }, builtInWorld);
  const still = step(trainerState, FIXED_DT, {
    aircraft: trainer, thrust: 1, brakes: 1, elevator: 0, fidelity: 'normal', gearDown: true,
  }, builtInWorld);
  assert.ok(rolled.omega.x < 0, `roll rate ${rolled.omega.x}`);
  assert.ok(bankOf(rolled.attitude) < 0);
  assert.ok(Math.abs(still.omega.x) < 1e-6);

  const jetState = settled(jet);
  const jetTorque = deriv(jetState, {
    aircraft: jet, thrust: 1, brakes: 1, elevator: 0, fidelity: 'realistic',
  }, builtInWorld);
  assert.ok(Math.abs(jetTorque.moment.x) < 1);
});

test('realistic jet thrust lags the detent and normal thrust does not', () => {
  const parked = parkedOnRunway(jet, builtInWorld);
  const full = engineThrust(jet, 1, 0, atmosphere(0).density, FIDELITY.realistic);
  const immediate = longitudinalForces(parked, jet, { thrust: 1, fidelity: 'normal', elevator: 0 }, builtInWorld);
  const lagged = longitudinalForces(parked, jet, { thrust: 1, fidelity: 'realistic', elevator: 0 }, builtInWorld);
  assert.ok(immediate.thrust > full * 0.95);
  assert.ok(lagged.thrust < full * 0.05);

  const early = fly(parked, 0.3, {
    aircraft: jet, thrust: 1, brakes: 1, elevator: 0, fidelity: 'realistic', gearDown: true,
  }, builtInWorld);
  const late = fly(early, 4.7, {
    aircraft: jet, thrust: 1, brakes: 1, elevator: 0, fidelity: 'realistic', gearDown: true,
  }, builtInWorld);
  assert.ok(early.engineSpool < 0.35, `early ${early.engineSpool}`);
  assert.ok(late.engineSpool > 0.9, `late ${late.engineSpool}`);

  const normal = fly(parked, 0.05, {
    aircraft: jet, thrust: 1, brakes: 1, elevator: 0, fidelity: 'normal', gearDown: true,
  }, builtInWorld);
  assert.ok(normal.engineSpool > 0.95);
});

test('arcade softens the stall and pulls sideslip out, and realistic breaks harder', () => {
  const over = jet.alphaStall + 6 * Math.PI / 180;
  const soft = liftCoefficient(jet, over, 0, 0, 'clean', FIDELITY.arcade);
  const mush = liftCoefficient(jet, over, 0, 0, 'clean', FIDELITY.normal);
  assert.ok(soft > jet.clMax * 0.9, `soft ${soft}`);
  assert.ok(mush > jet.clMax * 0.85, `mush ${mush}`);
  const dumped = liftCoefficient(jet, jet.alphaStall + 14 * Math.PI / 180, 0, 0, 'clean', FIDELITY.normal);
  assert.ok(dumped < jet.clMax * 0.8, `dumped ${dumped}`);

  const firm = pitchingCoefficient(trainer, over, 0, 0, 'clean', FIDELITY.realistic);
  const plain = pitchingCoefficient(trainer, over, 0, 0, 'clean', FIDELITY.normal);
  assert.ok(firm < plain);

  const trimmed = trim(trainer, 50, 500);
  const slipped = {
    ...trimmed.state,
    velocity: { ...trimmed.state.velocity, y: 12 },
  };
  const base = holdInputs(trainer, trimmed);
  let arcade = slipped;
  let normal = { ...slipped, velocity: { ...slipped.velocity }, attitude: { ...slipped.attitude } };
  let arcadeBank = 0;
  let normalBank = 0;
  for (let i = 0; i < Math.round(1.5 / FIXED_DT); i += 1) {
    arcade = step(arcade, FIXED_DT, { ...base, fidelity: 'arcade' });
    normal = step(normal, FIXED_DT, { ...base, fidelity: 'normal' });
    arcadeBank = Math.max(arcadeBank, Math.abs(bankOf(arcade.attitude)));
    normalBank = Math.max(normalBank, Math.abs(bankOf(normal.attitude)));
  }
  const arcadeSlip = Math.abs(longitudinalForces(arcade, trainer, { ...base, fidelity: 'arcade' }).beta);
  const normalSlip = Math.abs(longitudinalForces(normal, trainer, { ...base, fidelity: 'normal' }).beta);
  assert.ok(arcadeSlip < normalSlip * 0.5, `arcade ${arcadeSlip} normal ${normalSlip}`);
  assert.ok(arcadeBank < normalBank, `bank arcade ${arcadeBank} normal ${normalBank}`);
});

test('realistic overspeed and over-G end the flight, and the trainer ignores G', () => {
  assert.equal(envelopeEvent(6, 40, trainer, 'realistic'), null);
  assert.equal(envelopeEvent(6, 40, complex, 'realistic'), 'overstress');
  assert.equal(envelopeEvent(6, 40, complex, 'normal'), null);
  assert.equal(envelopeEvent(1, jet.vne + 10, jet, 'realistic'), 'overspeed');
  assert.equal(envelopeEvent(1, jet.vne + 10, jet, 'normal'), null);
  assert.ok(gearLimitMetersPerSecond('arcade') > gearLimitMetersPerSecond('normal'));
  assert.ok(gearLimitMetersPerSecond('normal') > gearLimitMetersPerSecond('realistic'));

  const trimmed = trim(complex, 70, 300);
  const fast = {
    ...trimmed.state,
    velocity: { x: complex.vne + 25, y: 0, z: 0 },
  };
  const crashed = step(fast, FIXED_DT, {
    aircraft: complex, thrust: 0.2, elevator: 0, fidelity: 'realistic', flaps: 'clean', gearDown: false,
  }, builtInWorld);
  assert.equal(crashed.crashed, true);
  assert.equal(crashed.crashReason, 'overspeed');

  const pulled = fly(trimmed.state, 1.2, {
    aircraft: trainer, elevator: 1, thrust: 1, fidelity: 'realistic', flaps: 'clean', gearDown: true,
  });
  assert.notEqual(pulled.crashReason, 'overstress');
});

test('an airborne start is the trim solution, including jet spool', () => {
  const started = airborneTrimmed(jet, builtInWorld);
  assert.ok(Math.abs(-started.state.position.z - jet.cruiseAltitude) < 1);
  assert.equal(started.state.engineSpool, started.trimmed.thrust);
  const held = fly(started.state, 10, {
    ...holdInputs(jet, started.trimmed, 'normal'),
    aircraft: jet,
  });
  const error = Math.abs(airspeed(held) - jet.cruiseSpeed) / jet.cruiseSpeed;
  assert.ok(error < 0.05, `error ${error}`);
  assert.equal(held.crashed, undefined);
});

test('arcade keeps more thrust at altitude and realistic cruise still holds', () => {
  const air = atmosphere(trainer.cruiseAltitude);
  const arcade = engineThrust(trainer, 1, 40, air.density, FIDELITY.arcade);
  const normal = engineThrust(trainer, 1, 40, air.density, FIDELITY.normal);
  assert.ok(arcade > normal * 1.05);

  const trimmed = trim(complex, complex.cruiseSpeed, complex.cruiseAltitude);
  const held = fly(trimmed.state, 10, holdInputs(complex, trimmed, 'realistic'));
  const error = Math.abs(airspeed(held) - complex.cruiseSpeed) / complex.cruiseSpeed;
  assert.ok(error < 0.05, `realistic hold ${error}`);
  assert.notEqual(held.crashReason, 'overstress');
});

test('the three meshes are not the same airplane', () => {
  function averageColor(aircraft) {
    const panels = aircraftPanels(aircraft, 0, 'chase');
    let r = 0;
    let g = 0;
    let b = 0;
    let count = 0;
    for (let i = 6; i < panels.length; i += 11) {
      r += panels[i];
      g += panels[i + 1];
      b += panels[i + 2];
      count += 1;
    }
    return [r / count, g / count, b / count];
  }
  const colors = airplanes.map(averageColor);
  for (let i = 0; i < colors.length; i += 1) {
    for (let j = i + 1; j < colors.length; j += 1) {
      const gap = Math.abs(colors[i][0] - colors[j][0])
        + Math.abs(colors[i][1] - colors[j][1])
        + Math.abs(colors[i][2] - colors[j][2]);
      assert.ok(gap > 0.08, `${i} ${j} ${gap}`);
    }
  }
});

test('an 1800 ft/min arrival crashes in realistic mode and not in arcade', () => {
  function arrive(fidelity) {
    const spawned = approachState(trainer, builtInWorld, {
      descent: 1800 / 196.850394,
      speed: 32.1,
      height: 6,
      distance: 180,
    });
    let state = spawned.state;
    for (let i = 0; i < 120 * 5; i += 1) {
      const pitch = pitchOf(state.attitude);
      const elevator = spawned.trimmed.elevator + 1.8 * (spawned.trimmed.alpha - pitch) - 0.3 * state.omega.y;
      state = step(state, FIXED_DT, {
        aircraft: trainer,
        elevator,
        thrust: 0.35,
        flaps: 'landing',
        aileron: 0,
        rudder: 0,
        brakes: 0,
        fidelity,
      }, builtInWorld);
      if (state.crashed || state.landingReport) break;
    }
    return state;
  }

  const realistic = arrive('realistic');
  assert.equal(realistic.crashed, true);
  assert.equal(realistic.crashReason, 'descent rate');
  const arcade = arrive('arcade');
  assert.notEqual(arcade.crashReason, 'descent rate');
});
