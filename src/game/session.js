import { airplaneById } from '../aircraft/catalog.js';
import { groundImpact } from './crash.js';
import { runwayControls } from '../input/keyboard.js';
import { isStalled } from '../ui/instruments.js';
import { altitudeOf, headingOf } from '../sim/frames.js';
import { airborneTrimmed, parkedOnRunway } from './spawn.js';
import { findAirport } from '../world/airports.js';
import { formatWind } from '../sim/wind.js';

export const NM = 1852;
export const GATE_DISTANCE = 5 * NM;
export const GATE_ALTITUDE = 450;
export const GATE_HEADING = 30;

export const CONTROL_LINES = [
  ['Pitch up', 'S', 'Pull the stick back. Springs back on release.'],
  ['Pitch down', 'W', 'Push the stick forward. Springs back on release.'],
  ['Roll', 'A / D', 'Springs back on release.'],
  ['Rudder', 'Q / E', 'Springs back on release.'],
  ['Thrust', 'Up / Down', 'Detents 0 through 10. Tap or hold.'],
  ['Flaps', 'F', 'Clean, takeoff, landing.'],
  ['Gear', 'G', 'Toggle. Fixed gear ignores it.'],
  ['Speedbrake', 'V', 'Jet and fighter. Adds drag.'],
  ['Afterburner', '9 / 10', 'Fighter only. Detents 0 through 8 are military thrust.'],
  ['Brakes', 'B', 'Toggle. A runway start is parked with brakes set.'],
  ['Trim', '[ / ]', 'Nose up and nose down. Stays where you leave it.'],
  ['Camera', 'C', 'Chase, then cockpit.'],
  ['Pause', 'P', 'Open or close the pause menu.'],
  ['Gamepad', 'Stick', 'Left stick flies. Bumpers rudder. Triggers step thrust 0–10.'],
];

export function defaultChoices(world) {
  const airports = world.airports;
  return {
    mode: 'free',
    fidelity: 'normal',
    aircraftId: 'trainer',
    worldId: world.id,
    airportId: airports[0].id,
    spawn: 'runway',
    departureId: airports[0].id,
    destinationId: airports[1]?.id ?? '',
    windFrom: 0,
    windKt: 0,
  };
}

export function canStart(choices, world) {
  if (!choices?.mode || !choices.fidelity || !choices.aircraftId || !choices.worldId) return false;
  if (!world || choices.worldId !== world.id) return false;
  if (choices.mode === 'free') {
    return Boolean(findAirport(world, choices.airportId))
      && (choices.spawn === 'runway' || choices.spawn === 'airborne');
  }
  if (choices.mode === 'cross') {
    if (!choices.departureId || !choices.destinationId) return false;
    if (choices.departureId === choices.destinationId) return false;
    return Boolean(findAirport(world, choices.departureId) && findAirport(world, choices.destinationId));
  }
  return false;
}

export function createSession(world, choices = defaultChoices(world)) {
  return {
    world,
    choices: { ...choices },
    phase: 'home',
    flight: null,
    card: null,
    gateArmed: false,
    stallOnFinal: false,
    wind: { fromDeg: 0, speed: 0 },
    fuel: null,
    navigation: null,
  };
}

export function fuelFor(choices, aircraft) {
  const burn = choices.mode === 'cross' && choices.fidelity === 'realistic';
  const capacity = aircraft.mass * 0.12;
  const reserve = capacity * 0.2;
  const endurance = 90 * 60;
  return {
    burn,
    capacity,
    reserve,
    rate: capacity / endurance,
    remaining: capacity,
    dryMass: aircraft.mass - capacity,
  };
}

export function tripFuel(fuel, seconds) {
  return fuel.rate * Math.max(0, seconds);
}

function feet(meters) {
  return Math.round(meters / 0.3048);
}

function formatHeading(heading) {
  const rounded = Math.round(heading * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
}

export function describeAirports(world) {
  const lines = [`Seed ${world?.seed ?? ''}`];
  const airports = world?.airports ?? [];
  for (const airport of airports) {
    const runway = airport.runways[0];
    lines.push(
      `${airport.name}, ${feet(airport.elevation)} ft, runway ${runway.name} heading ${formatHeading(runway.heading)}°, ${feet(runway.length)} ft`,
    );
  }
  const distances = [];
  for (let i = 0; i < airports.length; i += 1) {
    for (let j = i + 1; j < airports.length; j += 1) {
      distances.push(Math.hypot(
        airports[i].position.x - airports[j].position.x,
        airports[i].position.y - airports[j].position.y,
      ) / NM);
    }
  }
  if (distances.length) {
    lines.push(`Airports ${Math.min(...distances).toFixed(1)} to ${Math.max(...distances).toFixed(1)} nm apart`);
  }
  return lines;
}

function takeoffWarning(choices, aircraft, airport) {
  const runway = airport?.runways[0];
  if (choices.fidelity !== 'realistic' || aircraft?.engine !== 'jet' || !runway) return '';
  const short = runway.length < 1500;
  const high = airport.elevation >= 2000 * 0.3048;
  if (short && high) return 'This runway is short and high for the jet in realistic mode.';
  if (short) return 'This runway is short for the jet in realistic mode.';
  if (high) return 'This runway is high for the jet in realistic mode.';
  return '';
}

export function describeBriefing(choices, world, aircraft) {
  const wind = formatWind({
    fromDeg: choices?.windFrom,
    speed: choices?.windKt,
  });
  const worldLines = describeAirports(world);
  if (choices.mode !== 'cross') {
    const airport = findAirport(world, choices.airportId);
    const runway = airport?.runways[0];
    return {
      title: 'Free flight',
      lines: [
        ...worldLines,
        airport ? airport.name : 'Choose an airport',
        runway ? `Runway ${runway.name}, heading ${formatHeading(runway.heading)}°` : '',
        choices.spawn === 'airborne' ? 'Airborne, trimmed' : 'On the runway',
        wind,
        'No score. Reset returns to this spawn.',
        takeoffWarning(choices, aircraft, airport),
      ].filter(Boolean),
    };
  }
  const departure = findAirport(world, choices.departureId);
  const destination = findAirport(world, choices.destinationId);
  if (!departure || !destination || departure.id === destination.id) {
    return {
      title: 'Cross country',
      lines: [...worldLines, 'Choose two different airports.'],
    };
  }
  const runway = departure.runways[0];
  const distance = Math.hypot(
    destination.position.x - departure.position.x,
    destination.position.y - departure.position.y,
  );
  const ete = distance / aircraft.cruiseSpeed;
  const fuel = fuelFor(choices, aircraft);
  const needed = tripFuel(fuel, ete);
  const enough = !fuel.burn || fuel.capacity >= needed + fuel.reserve;
  const lines = [
    ...worldLines,
    `${departure.name} to ${destination.name}`,
    `Depart runway ${runway.name}, heading ${formatHeading(runway.heading)}°`,
    `${(distance / NM).toFixed(1)} nm`,
    `About ${Math.max(1, Math.round(ete / 60))} min at cruise`,
    wind,
  ];
  if (fuel.burn) {
    lines.push(`Fuel ${Math.round(fuel.capacity)} kg, reserve ${Math.round(fuel.reserve)} kg`);
    lines.push(enough
      ? 'Reserve covers the trip.'
      : 'Reserve is short for this trip. You can still start.');
  } else {
    lines.push('Fuel burn off');
  }
  const warning = takeoffWarning(choices, aircraft, departure);
  if (warning) lines.push(warning);
  return {
    title: 'Cross country',
    distanceNm: distance / NM,
    eteSeconds: ete,
    lines,
  };
}

function airborneControls(trimmed, aircraft) {
  return {
    ...runwayControls(),
    detent: trimmed.detent,
    elevatorTrim: trimmed.elevator,
    brakes: 0,
    gearDown: Boolean(aircraft.gearFixed),
  };
}

function spawnFlight(session, aircraft) {
  const { choices, world } = session;
  if (choices.mode === 'free' && choices.spawn === 'airborne') {
    const airport = findAirport(world, choices.airportId);
    const started = airborneTrimmed(aircraft, world, { runway: airport.runways[0] });
    started.state.fidelity = choices.fidelity;
    return {
      state: started.state,
      trimmed: started.trimmed,
      controls: airborneControls(started.trimmed, aircraft),
    };
  }
  const airportId = choices.mode === 'cross' ? choices.departureId : choices.airportId;
  const airport = findAirport(world, airportId);
  const state = parkedOnRunway(aircraft, world, { runway: airport.runways[0] });
  state.fidelity = choices.fidelity;
  return { state, trimmed: null, controls: runwayControls() };
}

export function startFlight(session) {
  if (!canStart(session.choices, session.world)) return session;
  const aircraft = airplaneById(session.choices.aircraftId);
  const spawned = spawnFlight(session, aircraft);
  session.phase = 'flying';
  session.flight = spawned;
  session.card = null;
  session.crash = null;
  session.gateArmed = false;
  session.stallOnFinal = false;
  session.fuel = fuelFor(session.choices, aircraft);
  session.navigation = null;
  if (session.choices.windFrom != null || session.choices.windKt != null) {
    session.wind = {
      fromDeg: Number(session.choices.windFrom) || 0,
      speed: Number(session.choices.windKt) || 0,
    };
  }
  return session;
}

export function restartFlight(session) {
  if (session.phase === 'home') return session;
  return startFlight(session);
}

export function returnHome(session) {
  session.phase = 'home';
  session.flight = null;
  session.card = null;
  session.crash = null;
  session.gateArmed = false;
  session.stallOnFinal = false;
  session.navigation = null;
  session.fuel = null;
  return session;
}

export function navigationTo(position, attitude, airport, runway) {
  const dx = runway.threshold.x - position.x;
  const dy = runway.threshold.y - position.y;
  const distance = Math.hypot(dx, dy);
  const bearing = (Math.atan2(dy, dx) * 180 / Math.PI + 360) % 360;
  let heading = headingOf(attitude) * 180 / Math.PI;
  heading = ((heading % 360) + 360) % 360;
  let headingError = heading - runway.heading;
  while (headingError > 180) headingError -= 360;
  while (headingError < -180) headingError += 360;
  const agl = altitudeOf(position) - airport.elevation;
  const inside = distance <= GATE_DISTANCE
    && agl <= GATE_ALTITUDE
    && agl >= 8
    && Math.abs(headingError) <= GATE_HEADING;
  return {
    destination: airport.name,
    bearing,
    distance,
    distanceNm: distance / NM,
    agl,
    headingError,
    inside,
  };
}

function destinationOf(session) {
  const airport = findAirport(session.world, session.choices.destinationId);
  if (!airport) return null;
  return { airport, runway: airport.runways[0] };
}

export function updateGate(session, state, forces = null, aircraft = null) {
  if (session.choices.mode !== 'cross' || !session.flight) {
    session.navigation = null;
    return session;
  }
  const destination = destinationOf(session);
  if (!destination) return session;
  const nav = navigationTo(state.position, state.attitude, destination.airport, destination.runway);
  session.navigation = nav;
  if (session.gateArmed && nav.agl > GATE_ALTITUDE + 30) {
    session.gateArmed = false;
    session.stallOnFinal = false;
  } else if (!session.gateArmed && nav.inside) {
    session.gateArmed = true;
  }
  if (session.gateArmed && forces && aircraft && nav.agl < 150) {
    if (isStalled(forces.alpha, aircraft.alphaStall, forces.airspeed)) session.stallOnFinal = true;
  }
  return session;
}

export function burnFuel(session, state, dt, thrustFraction) {
  if (!session.fuel?.burn) return state;
  const used = session.fuel.rate * (0.25 + 0.75 * Math.max(0, Math.min(1, thrustFraction))) * dt;
  session.fuel.remaining = Math.max(0, session.fuel.remaining - used);
  state.mass = session.fuel.dryMass + session.fuel.remaining;
  return state;
}

export function gradeLanding(report, fidelity, extras = {}) {
  const arcade = fidelity === 'arcade';
  const bands = arcade
    ? { offset: 22, heading: 12, speedLow: 1.05, speedHigh: 1.7, remaining: 0, descent: 1600 }
    : fidelity === 'realistic'
      ? { offset: 10, heading: 5, speedLow: 1.15, speedHigh: 1.4, remaining: 0, descent: 800 }
      : { offset: 12, heading: 7, speedLow: 1.1, speedHigh: 1.5, remaining: 0, descent: 1200 };
  const half = (extras.runwayWidth ?? 30) / 2;
  const checks = {
    centerline: Math.abs(report.centerlineOffset) <= bands.offset,
    heading: Math.abs(report.headingError) <= bands.heading,
    descent: report.descentRateFpm <= bands.descent,
    speed: report.speedRatio >= bands.speedLow && report.speedRatio <= bands.speedHigh,
    nosewheel: !report.nosewheelFirst,
    remaining: report.runwayRemaining >= bands.remaining,
    excursion: Math.abs(report.centerlineOffset) <= half + 8 && report.runwayRemaining >= 0,
  };
  if (arcade) {
    const weights = {
      centerline: 20, heading: 15, descent: 20, speed: 20, nosewheel: 15, remaining: 10,
    };
    let score = 0;
    for (const key of Object.keys(weights)) {
      if (checks[key]) score += weights[key];
    }
    return { fidelity, score, passed: score >= 60, checks, outcome: 'score' };
  }
  const passed = checks.centerline && checks.heading && checks.descent
    && checks.speed && checks.nosewheel && checks.remaining
    && (fidelity !== 'realistic' || (checks.excursion && !extras.stallOnFinal));
  return {
    fidelity,
    score: null,
    passed,
    checks,
    outcome: passed ? 'pass' : 'fail',
  };
}

export function observeFlight(session, state, aircraft, forces = null, dt = 0, thrustFraction = 0) {
  if (session.phase !== 'flying') return session;
  session.flight.state = state;
  updateGate(session, state, forces, aircraft);
  burnFuel(session, state, dt, thrustFraction);
  if (state.crashed) {
    const reason = state.crashReason || 'crash';
    if (groundImpact(reason)) {
      session.phase = 'crashing';
      session.crash = { reason, age: 0 };
      session.card = { kind: 'crash', reason };
      return session;
    }
    session.phase = 'report';
    session.card = { kind: 'crash', reason };
    session.crash = null;
    return session;
  }
  if (session.choices.mode === 'cross' && state.landingReport && !session.gateArmed) {
    state.landingReport = null;
  }
  if (session.choices.mode === 'cross' && session.gateArmed && state.landingReport) {
    const destination = destinationOf(session);
    session.phase = 'report';
    session.card = {
      kind: 'landing',
      report: state.landingReport,
      grade: gradeLanding(state.landingReport, session.choices.fidelity, {
        stallOnFinal: session.stallOnFinal,
        runwayWidth: destination?.runway.width,
      }),
    };
  }
  return session;
}
