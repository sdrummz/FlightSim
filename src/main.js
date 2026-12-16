import { airplaneById, airplanes } from './aircraft/catalog.js';
import { createImpactAudio } from './audio/impact.js';
import { createStallHorn } from './audio/stall.js';
import { afterburnerOpen, audioActive, createFlightAudio, jetRpm, pistonRpm } from './audio/synth.js';
import { advanceCrash, crashSentence } from './game/crash.js';
import {
  CONTROL_LINES,
  canStart,
  createSession,
  describeBriefing,
  observeFlight,
  restartFlight,
  returnHome,
  startFlight,
} from './game/session.js';
import { commandElevator, createKeyboard, keyDown, keyUp, stepKeyboard } from './input/keyboard.js';
import { createGamepad, pollGamepad } from './input/gamepad.js';
import { startLoop } from './loop.js';
import { backingScale, pictureOf, shouldPaint } from './render/budget.js';
import { crashFlash } from './render/impact.js';
import { createScene } from './render/scene.js';
import { longitudinalForces } from './sim/aero.js';
import { step } from './sim/integrate.js';
import { withWind } from './sim/wind.js';
import { drawPanel, panelReading } from './ui/instruments.js';
import { createMap } from './ui/map.js';
import { freshSeed, generateWorld } from './world/generate.js';
import { readHistory, rememberWorld } from './world/history.js';
import { builtInWorld } from './world/terrain.js';

const canvas = document.querySelector('#view');
const mapCanvas = document.querySelector('#map');
const panel = document.querySelector('#panel');
const status = document.querySelector('#status');
const home = document.querySelector('#home');
const pauseMenu = document.querySelector('#pause');
const reportCard = document.querySelector('#report');
const gl = canvas.getContext('webgl2', { alpha: false, antialias: true, preserveDrawingBuffer: true });
const panelCtx = panel.getContext('2d');
const mapCtx = mapCanvas.getContext('2d');
const flightMap = createMap();
const MAP_SIZE = 220;

const keyboard = createKeyboard();
const gamepad = createGamepad();
const horn = createStallHorn();
const synth = createFlightAudio();
const impact = createImpactAudio();
const impactFlash = document.querySelector('#impact');
const PICTURE_KEY = 'flightsim-picture';
const session = createSession(builtInWorld);
let seenReset = 0;

const flightKeys = [
  'ArrowUp', 'ArrowDown', 'KeyW', 'KeyS', 'KeyA', 'KeyD', 'KeyQ', 'KeyE',
  'KeyF', 'KeyG', 'KeyV', 'KeyB', 'KeyC', 'KeyP', 'KeyR', 'BracketLeft', 'BracketRight',
];

const fields = {
  aircraft: document.querySelector('#aircraft'),
  world: document.querySelector('#world'),
  generate: document.querySelector('#generate'),
  seed: document.querySelector('#seed-line'),
  airport: document.querySelector('#airport'),
  departure: document.querySelector('#departure'),
  destination: document.querySelector('#destination'),
  briefing: document.querySelector('#briefing'),
  start: document.querySelector('#start'),
  hint: document.querySelector('#start-hint'),
  freeOptions: document.querySelector('#free-options'),
  crossOptions: document.querySelector('#cross-options'),
  windFrom: document.querySelector('#wind-from'),
  windSpeed: document.querySelector('#wind-speed'),
};

function fillSelect(select, options, selected) {
  select.replaceChildren();
  for (const option of options) {
    const node = document.createElement('option');
    node.value = option.value;
    node.textContent = option.label;
    select.append(node);
  }
  if (selected) select.value = selected;
}

function fillControls(list) {
  list.replaceChildren();
  for (const [action, key, detail] of CONTROL_LINES) {
    const actionNode = document.createElement('dt');
    actionNode.textContent = action;
    const keyNode = document.createElement('dd');
    keyNode.className = 'key';
    keyNode.textContent = key;
    const detailNode = document.createElement('dd');
    detailNode.textContent = detail;
    list.append(actionNode, keyNode, detailNode);
  }
}

function currentPicture() {
  const id = document.querySelector('input[name="picture"]:checked')?.value;
  return pictureOf(id);
}

function loadPicture() {
  let saved = 'balanced';
  try {
    saved = localStorage.getItem(PICTURE_KEY) || 'balanced';
  } catch {
    saved = 'balanced';
  }
  const input = document.querySelector(`input[name="picture"][value="${saved}"]`);
  if (input) input.checked = true;
}

function readChoices() {
  const mode = document.querySelector('input[name="mode"]:checked')?.value ?? '';
  const fidelity = document.querySelector('input[name="fidelity"]:checked')?.value ?? '';
  const spawn = document.querySelector('input[name="spawn"]:checked')?.value ?? '';
  return {
    mode,
    fidelity,
    aircraftId: fields.aircraft.value,
    worldId: fields.world.value,
    airportId: fields.airport.value,
    spawn,
    departureId: fields.departure.value,
    destinationId: fields.destination.value,
    windFrom: Number(fields.windFrom.value),
    windKt: Number(fields.windSpeed.value),
  };
}

function writeChoices(choices) {
  const mode = document.querySelector(`input[name="mode"][value="${choices.mode}"]`);
  const fidelity = document.querySelector(`input[name="fidelity"][value="${choices.fidelity}"]`);
  const spawn = document.querySelector(`input[name="spawn"][value="${choices.spawn}"]`);
  if (mode) mode.checked = true;
  if (fidelity) fidelity.checked = true;
  if (spawn) spawn.checked = true;
  fields.aircraft.value = choices.aircraftId;
  fields.world.value = choices.worldId;
  fields.airport.value = choices.airportId;
  fields.departure.value = choices.departureId;
  fields.destination.value = choices.destinationId;
  if (choices.windFrom != null) fields.windFrom.value = String(choices.windFrom);
  if (choices.windKt != null) fields.windSpeed.value = String(choices.windKt);
}

function activeWorld() {
  return withWind(session.world, session.wind);
}

function storage() {
  try {
    return localStorage;
  } catch {
    return null;
  }
}

function resolveWorld(id) {
  if (!id || id === builtInWorld.id) return builtInWorld;
  const seed = id.startsWith('seed:') ? id.slice('seed:'.length) : id;
  return generateWorld(seed);
}

function fillAirports(next) {
  const options = next.airports.map((airport) => ({
    value: airport.id,
    label: airport.name,
  }));
  const destination = options[1]?.value ?? options[0].value;
  fillSelect(fields.airport, options, options[0].value);
  fillSelect(fields.departure, options, options[0].value);
  fillSelect(fields.destination, options, destination);
}

function fillWorlds(selected) {
  const recent = readHistory(storage());
  const options = [
    { value: builtInWorld.id, label: builtInWorld.name },
    ...recent.map((item) => ({
      value: item.id,
      label: `${item.name} · ${item.seed}`,
    })),
  ];
  fillSelect(fields.world, options, selected);
}

function refreshHome() {
  let choices = readChoices();
  if (choices.worldId !== session.world.id) {
    session.world = resolveWorld(choices.worldId);
    fillAirports(session.world);
    choices = readChoices();
  }
  Object.assign(session.choices, choices);
  const aircraft = airplaneById(choices.aircraftId);
  const briefing = describeBriefing(choices, session.world, aircraft);
  fields.briefing.textContent = [briefing.title, ...briefing.lines].join('\n');
  fields.seed.textContent = `Seed ${session.world.seed}`;
  const ready = canStart(choices, session.world);
  fields.start.disabled = !ready;
  fields.freeOptions.hidden = choices.mode !== 'free';
  fields.crossOptions.hidden = choices.mode !== 'cross';
  if (!choices.mode || !choices.fidelity || !choices.aircraftId) {
    fields.hint.textContent = 'Choose a mode, a difficulty, and an airplane.';
  } else if (choices.mode === 'cross' && choices.departureId === choices.destinationId) {
    fields.hint.textContent = 'Departure and destination have to be different airports.';
  } else if (!ready) {
    fields.hint.textContent = 'Finish the choices before starting.';
  } else {
    fields.hint.textContent = '';
  }
}

function applyControls(controls) {
  Object.assign(keyboard.controls, controls);
  keyboard.controls.paused = false;
}

function showFlight() {
  home.hidden = true;
  pauseMenu.hidden = true;
  reportCard.hidden = true;
  impact.reset();
  impact.arm();
  if (impactFlash) impactFlash.style.opacity = '0';
  canvas.hidden = false;
  mapCanvas.hidden = false;
  panel.hidden = false;
  status.hidden = false;
  resize();
}

function showHome() {
  canvas.hidden = true;
  mapCanvas.hidden = true;
  panel.hidden = true;
  status.hidden = true;
  pauseMenu.hidden = true;
  reportCard.hidden = true;
  home.hidden = false;
  writeChoices(session.choices);
  refreshHome();
}

function showPause() {
  const choices = session.choices;
  const aircraft = airplaneById(choices.aircraftId);
  const mode = choices.mode === 'cross' ? 'Cross country' : 'Free flight';
  document.querySelector('#pause-summary').textContent = [
    mode,
    choices.fidelity,
    aircraft.name,
    session.world.name,
  ].join(' · ');
  pauseMenu.hidden = false;
  reportCard.hidden = true;
}

function formatReport(card) {
  if (!card) return '';
  if (card.kind === 'crash') return crashSentence(card.reason);
  const report = card.report;
  const lines = [
    `Centerline ${report.centerlineOffset.toFixed(1)} m`,
    `Heading ${report.headingError.toFixed(1)}°`,
    `Descent ${Math.round(report.descentRateFpm)} ft/min`,
    `Speed ${report.speedRatio.toFixed(2)} times the reference`,
    report.nosewheelFirst ? 'Nosewheel first' : 'Mains first',
    `Runway remaining ${Math.round(report.runwayRemaining)} m`,
  ];
  if (card.grade?.outcome === 'score') lines.push(`Score ${card.grade.score}`);
  else if (card.grade) lines.push(card.grade.passed ? 'Pass' : 'Fail');
  return lines.join('\n');
}

function showReport() {
  const card = session.card;
  document.querySelector('#report-title').textContent = card?.kind === 'crash' ? 'Crashed' : 'Landing';
  document.querySelector('#report-body').textContent = formatReport(card);
  reportCard.hidden = false;
  pauseMenu.hidden = true;
  keyboard.controls.paused = true;
}

function beginFlight() {
  refreshHome();
  if (!canStart(session.choices, session.world)) return;
  startFlight(session);
  seenReset = keyboard.resetCount;
  applyControls(session.flight.controls);
  showFlight();
  horn.resume();
  synth.resume();
}

function resize() {
  if (!gl || canvas.hidden) return;
  const dpr = backingScale(window.devicePixelRatio || 1, currentPicture());
  const width = Math.max(1, Math.floor(canvas.clientWidth * dpr));
  const height = Math.max(1, Math.floor(canvas.clientHeight * dpr));
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
    gl.viewport(0, 0, width, height);
  }
  const panelWidth = Math.max(1, Math.floor(panel.clientWidth * dpr));
  const panelHeight = Math.max(1, Math.floor(panel.clientHeight * dpr));
  if (panel.width !== panelWidth || panel.height !== panelHeight) {
    panel.width = panelWidth;
    panel.height = panelHeight;
  }
  panelCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

function aircraftNow() {
  return session.flight?.state?.aircraft ?? airplaneById(session.choices.aircraftId);
}

function inputs() {
  const controls = keyboard.controls;
  const aircraft = aircraftNow();
  return {
    aircraft,
    elevator: commandElevator(controls),
    pitchStick: controls.elevator,
    detent: controls.detent,
    aileron: controls.aileron,
    rudder: controls.rudder,
    flaps: controls.flaps,
    brakes: controls.brakes,
    gearDown: controls.gearDown,
    speedbrake: controls.speedbrake,
    fidelity: session.choices.fidelity,
  };
}

function showStatus(reading) {
  if (session.phase === 'paused') status.textContent = '';
  else if (reading.crashed) status.textContent = crashSentence(reading.crashReason);
  else if (reading.distanceNm != null) {
    const bearing = String(Math.round(reading.bearingDeg)).padStart(3, '0');
    status.textContent = `${reading.destination}  ${bearing}°  ${reading.distanceNm.toFixed(1)} NM`;
  } else status.textContent = `${reading.aircraftName} · ${reading.fidelity}`;
}

const airplaneLabels = {
  trainer: 'Trainer',
  complex: 'Complex single',
  jet: 'Light jet',
  fighter: 'Fighter',
};
fillSelect(fields.aircraft, airplanes.map((aircraft) => ({
  value: aircraft.id,
  label: airplaneLabels[aircraft.id] ?? aircraft.name,
})), session.choices.aircraftId);
fillWorlds(session.choices.worldId);
fillAirports(session.world);
fields.airport.value = session.choices.airportId;
fields.departure.value = session.choices.departureId;
fields.destination.value = session.choices.destinationId;
fillControls(document.querySelector('#controls'));
fillControls(document.querySelector('#pause-controls'));
home.addEventListener('change', refreshHome);
fields.generate.addEventListener('click', () => {
  const next = generateWorld(freshSeed());
  rememberWorld(storage(), next);
  session.world = next;
  fillWorlds(next.id);
  fillAirports(next);
  refreshHome();
});
fields.start.addEventListener('click', beginFlight);
document.querySelector('#resume').addEventListener('click', () => {
  if (session.phase !== 'paused') return;
  keyboard.controls.paused = false;
  session.phase = 'flying';
  pauseMenu.hidden = true;
});
document.querySelector('#restart').addEventListener('click', () => {
  restartFlight(session);
  seenReset = keyboard.resetCount;
  applyControls(session.flight.controls);
  showFlight();
});
document.querySelector('#home-from-pause').addEventListener('click', () => {
  keyboard.controls.paused = false;
  returnHome(session);
  showHome();
});
document.querySelector('#retry').addEventListener('click', () => {
  restartFlight(session);
  seenReset = keyboard.resetCount;
  applyControls(session.flight.controls);
  showFlight();
});
document.querySelector('#home-from-report').addEventListener('click', () => {
  keyboard.controls.paused = false;
  returnHome(session);
  showHome();
});
loadPicture();
for (const input of document.querySelectorAll('input[name="picture"]')) {
  input.addEventListener('change', () => {
    try {
      localStorage.setItem(PICTURE_KEY, input.value);
    } catch {
      // A private window can refuse storage. The radio still applies.
    }
  });
}
refreshHome();

window.addEventListener('keydown', (event) => {
  if (session.phase === 'home' || session.phase === 'report') return;
  if (event.repeat) return;
  if (flightKeys.includes(event.code)) event.preventDefault();
  if (keyDown(keyboard, event.code)) horn.resume();
});

window.addEventListener('keyup', (event) => {
  if (session.phase === 'home' || session.phase === 'report') return;
  keyUp(keyboard, event.code);
});

if (!gl) {
  status.hidden = false;
  status.textContent = 'WebGL2 is not available in this browser.';
} else {
  window.addEventListener('resize', resize);
  let scene = null;
  try {
    scene = createScene(gl, () => session.world);
  } catch (error) {
    status.hidden = false;
    status.textContent = error.message;
  }
  if (scene) {
    let lastPaint = 0;
    let heldPause = false;
    startLoop(
      (dt) => {
        if (session.phase === 'home' || session.phase === 'report' || session.phase === 'crashing' || !session.flight) return;
        const aircraft = aircraftNow();
        stepKeyboard(keyboard, dt, aircraft, pollGamepad(gamepad));
        if (keyboard.resetCount !== seenReset) {
          seenReset = keyboard.resetCount;
          restartFlight(session);
          applyControls(session.flight.controls);
          return;
        }
        if (keyboard.controls.paused) {
          if (session.phase === 'flying') session.phase = 'paused';
          return;
        }
        if (session.phase === 'paused') session.phase = 'flying';
        if (dt === 0) return;
        const command = inputs();
        session.flight.state = step(session.flight.state, dt, command, activeWorld());
        const forces = longitudinalForces(session.flight.state, aircraft, command, activeWorld());
        observeFlight(session, session.flight.state, aircraft, forces, dt, command.detent / 10);
        if (session.phase === 'report') keyboard.controls.paused = true;
      },
      ({ steps, frameDt }) => {
        const snapshot = {
          phase: session.phase,
          choices: { ...session.choices },
          canStart: canStart(session.choices, session.world),
          card: session.card,
          gateArmed: session.gateArmed,
          steps,
        };
        if (session.phase === 'home' || !session.flight) {
          synth.update({ active: false });
          window.flightsim = { ...snapshot, audio: synth.state };
          return;
        }
        advanceCrash(session, frameDt);
        const crashing = session.phase === 'crashing';
        if (crashing && session.crash) {
          impact.play(session.crash.reason);
          if (impactFlash) impactFlash.style.opacity = String(crashFlash(session.crash.age));
          reportCard.hidden = true;
        } else if (impactFlash) {
          impactFlash.style.opacity = '0';
        }
        if (session.phase === 'paused') showPause();
        else pauseMenu.hidden = true;
        if (session.phase === 'report') showReport();
        const controls = keyboard.controls;
        const aircraft = aircraftNow();
        const command = inputs();
        const forces = longitudinalForces(session.flight.state, aircraft, command, activeWorld());
        const reading = panelReading(
          session.flight.state,
          controls,
          forces,
          aircraft,
          session.navigation,
          session.wind,
        );
        const freeze = session.phase === 'paused' || session.phase === 'report';
        if (!freeze) heldPause = false;
        const picture = currentPicture();
        const elapsed = lastPaint ? (performance.now() - lastPaint) / 1000 : 1;
        const impactFrame = crashing && (session.crash?.age ?? 1) < 0.16;
        const paint = !document.hidden && !heldPause && (impactFrame || shouldPaint(elapsed, picture));
        let drawn = null;
        if (paint) {
          resize();
          drawn = scene.draw(session.flight.state, Math.min(Math.max(frameDt || 0, 0), 0.05), steps, controls.camera, {
            flaps: controls.flaps,
            gearDown: controls.gearDown,
            crashAge: crashing ? session.crash.age : -1,
          });
          canvas.dataset.glError = String(drawn?.error ?? 0);
          canvas.dataset.picture = picture.id;
          drawPanel(panelCtx, reading, panel.clientWidth, panel.clientHeight);
          if (mapCanvas.width !== MAP_SIZE) {
            mapCanvas.width = MAP_SIZE;
            mapCanvas.height = MAP_SIZE;
          }
          flightMap.draw(
            mapCtx,
            session.world,
            session.flight.state.position,
            reading.heading * Math.PI / 180,
            MAP_SIZE,
            session.choices.mode === 'cross' ? session.choices.destinationId : null,
          );
          lastPaint = performance.now();
          if (freeze) heldPause = true;
        }
        const soundOn = audioActive(session.phase, controls.paused) && !document.hidden;
        const throttle = command.detent / 10;
        const rpm = aircraft.engine === 'jet'
          ? jetRpm(throttle, session.flight.state.engineSpool)
          : pistonRpm(throttle, forces.airspeed, aircraft.cruiseSpeed);
        synth.update({
          active: soundOn,
          throttle,
          airspeed: forces.airspeed,
          rpm,
          engine: aircraft.engine,
          burner: afterburnerOpen(throttle, aircraft.military),
        });
        horn.update(reading.stalled, !soundOn);
        showStatus(reading);
        window.flightsim = {
          ...snapshot,
          reading,
          controls,
          drawn,
          audio: synth.state,
          picture: picture.id,
          crash: session.crash ?? null,
        };
      },
      () => session.phase !== 'flying',
    );
  }
}
