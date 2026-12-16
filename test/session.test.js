import assert from 'node:assert/strict';
import test from 'node:test';
import { trainer } from '../src/aircraft/trainer.js';
import { approachState } from '../src/game/spawn.js';
import {
  canStart,
  createSession,
  defaultChoices,
  describeBriefing,
  fuelFor,
  gradeLanding,
  navigationTo,
  observeFlight,
  restartFlight,
  returnHome,
  startFlight,
  tripFuel,
  GATE_ALTITUDE,
} from '../src/game/session.js';
import { landingReport } from '../src/game/landing.js';
import { FIXED_DT } from '../src/loop.js';
import { frameBudget } from '../src/loop.js';
import { longitudinalForces } from '../src/sim/aero.js';
import { altitudeOf, pitchOf } from '../src/sim/frames.js';
import { step } from '../src/sim/integrate.js';
import { builtInWorld } from '../src/world/terrain.js';
import { north } from '../src/world/airports.js';

const world = builtInWorld;

function choices(overrides = {}) {
  return { ...defaultChoices(world), ...overrides };
}

test('a flight cannot start with a missing choice or the same airport twice', () => {
  const session = createSession(world);
  assert.equal(canStart(choices(), world), true);
  assert.equal(canStart(choices({ mode: '' }), world), false);
  assert.equal(canStart(choices({ fidelity: '' }), world), false);
  assert.equal(canStart(choices({ aircraftId: '' }), world), false);
  assert.equal(canStart(choices({ mode: 'free', airportId: '' }), world), false);
  assert.equal(canStart(choices({
    mode: 'cross',
    departureId: 'harbor',
    destinationId: 'harbor',
  }), world), false);
  assert.equal(canStart(choices({
    mode: 'cross',
    departureId: 'harbor',
    destinationId: 'north',
  }), world), true);

  session.choices = choices({ mode: 'cross', departureId: 'harbor', destinationId: 'harbor' });
  startFlight(session);
  assert.equal(session.phase, 'home');
  assert.equal(session.flight, null);
});

test('homepage keeps the choices, and a new difficulty does not keep the old flight', () => {
  const session = createSession(world, choices({ fidelity: 'arcade', aircraftId: 'complex' }));
  startFlight(session);
  session.flight.state.position.x = 9000;
  session.flight.state.crashed = true;
  session.flight.state.crashReason = 'wing strike';
  returnHome(session);
  assert.equal(session.phase, 'home');
  assert.equal(session.flight, null);
  assert.equal(session.choices.fidelity, 'arcade');
  assert.equal(session.choices.aircraftId, 'complex');

  session.choices.fidelity = 'realistic';
  session.choices.aircraftId = 'jet';
  startFlight(session);
  assert.equal(session.phase, 'flying');
  assert.equal(session.flight.state.fidelity, 'realistic');
  assert.equal(session.flight.state.aircraft.id, 'jet');
  assert.equal(session.flight.state.crashed, undefined);
  assert.ok(session.flight.state.position.x < 1000);
});

test('free flight has no win state and restart returns to the same spawn', () => {
  const runway = createSession(world, choices({ spawn: 'runway', airportId: 'north' }));
  startFlight(runway);
  const spawnX = runway.flight.state.position.x;
  assert.equal(runway.flight.controls.detent, 0);
  assert.equal(runway.flight.controls.brakes, 1);
  runway.flight.state.position.x += 400;
  runway.flight.state.landingReport = { centerlineOffset: 1 };
  observeFlight(runway, runway.flight.state, runway.flight.state.aircraft);
  assert.equal(runway.phase, 'flying');
  assert.equal(runway.card, null);

  restartFlight(runway);
  assert.equal(runway.phase, 'flying');
  assert.ok(Math.abs(runway.flight.state.position.x - spawnX) < 1);
  assert.equal(runway.flight.state.landingReport, undefined);

  const airborne = createSession(world, choices({ spawn: 'airborne', aircraftId: 'jet' }));
  startFlight(airborne);
  assert.ok(airborne.flight.controls.detent > 0);
  assert.equal(airborne.flight.controls.brakes, 0);
  assert.equal(airborne.flight.controls.gearDown, false);
  assert.ok(Math.hypot(
    airborne.flight.state.velocity.x,
    airborne.flight.state.velocity.y,
    airborne.flight.state.velocity.z,
  ) > 40);
});

test('retry starts the same flight and a crash shows its reason', () => {
  const session = createSession(world, choices({ mode: 'cross', fidelity: 'normal' }));
  startFlight(session);
  session.flight.state.crashed = true;
  session.flight.state.crashReason = 'wing strike';
  observeFlight(session, session.flight.state, trainer);
  assert.equal(session.phase, 'crashing');
  assert.equal(session.card.kind, 'crash');
  assert.equal(session.card.reason, 'wing strike');
  assert.equal(session.crash.reason, 'wing strike');

  session.flight.state.crashReason = 'overspeed';
  session.phase = 'flying';
  observeFlight(session, session.flight.state, trainer);
  assert.equal(session.phase, 'report');
  assert.equal(session.card.reason, 'overspeed');

  restartFlight(session);
  assert.equal(session.phase, 'flying');
  assert.equal(session.card, null);
  assert.equal(session.crash, null);
  assert.equal(session.choices.mode, 'cross');
  assert.equal(session.flight.state.crashed, undefined);
  assert.equal(session.flight.controls.detent, 0);
  assert.equal(session.flight.controls.brakes, 1);
});

test('resume does not spend time that piled up while the menu was open', () => {
  let accumulator = 0.02;
  const paused = frameBudget(accumulator, 2, true);
  assert.equal(paused.steps, 0);
  assert.equal(paused.accumulator, 0);
  const resumed = frameBudget(paused.accumulator, FIXED_DT, false);
  assert.equal(resumed.steps, 1);
  accumulator = resumed.accumulator;
  assert.ok(accumulator < FIXED_DT);
});

test('the approach gate, go-around, and briefing use the two built-in airports', () => {
  const session = createSession(world, choices({ mode: 'cross' }));
  startFlight(session);
  observeFlight(session, session.flight.state, trainer);
  assert.equal(session.gateArmed, false);
  assert.ok(session.navigation.distanceNm > 5);

  const runway = north.runways[0];
  const inside = approachState(trainer, world, {
    runway,
    speed: 32,
    height: 40,
    distance: 700,
    descent: 2,
  }).state;
  observeFlight(session, inside, trainer);
  assert.equal(session.gateArmed, true);

  const climbed = {
    ...inside,
    position: { ...inside.position, z: -(north.elevation + GATE_ALTITUDE + 80) },
  };
  observeFlight(session, climbed, trainer);
  assert.equal(session.gateArmed, false);

  const briefing = describeBriefing(session.choices, world, trainer);
  assert.ok(briefing.distanceNm > 5);
  assert.ok(briefing.lines.some((line) => line.includes('Harbor Field')));
  assert.ok(briefing.lines.some((line) => line.includes('North Field')));
  assert.ok(briefing.lines.some((line) => line.includes('calm')));

  const aimed = navigationTo(
    { x: runway.threshold.x - 1000, y: runway.threshold.y, z: -100 },
    inside.attitude,
    north,
    runway,
  );
  assert.ok(aimed.bearing < 5 || aimed.bearing > 355);
});

test('a short cross-country landing report matches the telemetry', () => {
  const session = createSession(world, choices({ mode: 'cross', fidelity: 'normal' }));
  startFlight(session);
  const runway = north.runways[0];
  const spawned = approachState(trainer, world, {
    runway,
    speed: 32.1,
    height: 18,
    distance: 280,
    descent: 3.2,
  });
  let state = spawned.state;
  let previous = state;
  for (let i = 0; i < 120 * 25; i += 1) {
    const pitch = pitchOf(state.attitude);
    const elevator = spawned.trimmed.elevator + 1.8 * (spawned.trimmed.alpha - pitch) - 0.3 * state.omega.y;
    previous = state;
    state = step(state, FIXED_DT, {
      aircraft: trainer,
      elevator,
      thrust: 0.35,
      flaps: 'landing',
      aileron: 0,
      rudder: 0,
      brakes: 0,
      fidelity: 'normal',
    }, world);
    const forces = longitudinalForces(state, trainer, { elevator, thrust: 0.35, flaps: 'landing' }, world);
    observeFlight(session, state, trainer, forces, FIXED_DT, 0.35);
    if (session.phase === 'report') break;
  }
  assert.equal(session.phase, 'report');
  assert.equal(session.card.kind, 'landing');
  const fresh = landingReport(state, trainer, runway, previous);
  assert.equal(session.card.report.centerlineOffset, state.landingReport.centerlineOffset);
  assert.equal(session.card.report.headingError, state.landingReport.headingError);
  assert.equal(session.card.report.descentRate, state.landingReport.descentRate);
  assert.ok(Math.abs(session.card.report.centerlineOffset - fresh.centerlineOffset) < 5);
  assert.ok(Math.abs(session.card.report.descentRate - fresh.descentRate) < 1);
  assert.equal(session.card.report.airspeed, state.landingReport.airspeed);
  assert.equal(session.card.grade.checks.speed, false);
  assert.ok(altitudeOf(state.position) < north.elevation + 5);
});

test('realistic cross-country burns fuel and arcade does not', () => {
  const realistic = fuelFor(choices({ mode: 'cross', fidelity: 'realistic' }), trainer);
  const arcade = fuelFor(choices({ mode: 'cross', fidelity: 'arcade' }), trainer);
  assert.equal(realistic.burn, true);
  assert.equal(arcade.burn, false);
  assert.ok(tripFuel(realistic, 60) > 0);
  assert.equal(tripFuel(arcade, 60), arcade.rate * 60);

  const session = createSession(world, choices({ mode: 'cross', fidelity: 'realistic' }));
  startFlight(session);
  const before = session.flight.state.mass;
  observeFlight(session, session.flight.state, trainer, null, 30, 1);
  assert.ok(session.flight.state.mass < before);
  assert.ok(session.fuel.remaining < session.fuel.capacity);

  const parked = gradeLanding({
    centerlineOffset: 30,
    headingError: 0,
    descentRateFpm: 200,
    speedRatio: 1.3,
    nosewheelFirst: false,
    runwayRemaining: 400,
  }, 'realistic');
  assert.equal(parked.passed, false);
  const wide = gradeLanding({
    centerlineOffset: 18,
    headingError: 9,
    descentRateFpm: 700,
    speedRatio: 1.45,
    nosewheelFirst: false,
    runwayRemaining: 200,
  }, 'arcade');
  assert.equal(wide.outcome, 'score');
  assert.ok(wide.score >= 60);
});
