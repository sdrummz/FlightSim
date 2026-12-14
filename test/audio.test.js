import assert from 'node:assert/strict';
import test from 'node:test';
import {
  audioActive,
  engineFrequency,
  engineGain,
  jetFanHz,
  jetRushHz,
  jetRpm,
  pistonCutoff,
  pistonFiringHz,
  pistonLope,
  pistonRpm,
  windGain,
} from '../src/audio/synth.js';

test('engine and wind sound follow the session, the throttle, and the airspeed', () => {
  assert.equal(audioActive('flying', false), true);
  assert.equal(audioActive('flying', true), false);
  assert.equal(audioActive('home', false), false);
  assert.equal(audioActive('paused', false), false);
  assert.equal(audioActive('report', false), false);

  assert.equal(engineGain(0.8, 40, false), 0);
  assert.equal(windGain(50, false), 0);
  assert.ok(engineGain(0.2, 20, true) > 0);
  assert.ok(engineGain(1, 40, true) > engineGain(0.2, 20, true));
  assert.equal(windGain(8, true), 0);
  assert.ok(windGain(50, true) > windGain(20, true));

  const idle = pistonRpm(0, 0, 60);
  const full = pistonRpm(1, 60, 60);
  assert.ok(full > idle + 800);
  assert.ok(engineFrequency(full, 'piston') > engineFrequency(idle, 'piston'));

  assert.ok(jetRpm(1, 1) > jetRpm(0, 0));
  assert.ok(jetRpm(1, 0.2) < jetRpm(1, 1));
  assert.ok(engineFrequency(jetRpm(1, 1), 'jet') > engineFrequency(jetRpm(0, 0), 'jet'));
});

test('a piston fires with the crank and lopes at idle, and a jet whine rises with the fan', () => {
  const idle = pistonRpm(0, 0, 60);
  const full = pistonRpm(1, 60, 60);
  assert.equal(pistonFiringHz(2400), 80);
  assert.ok(pistonFiringHz(full) > pistonFiringHz(idle));
  assert.ok(pistonLope(0) > pistonLope(1) + 0.1);
  assert.ok(pistonCutoff(1, full) > pistonCutoff(0, idle) + 800);
  assert.ok(jetFanHz(jetRpm(1, 1)) > jetFanHz(jetRpm(0, 0)) + 200);
  assert.ok(jetRushHz(1) > jetRushHz(0) + 1000);
  assert.equal(engineFrequency(idle, 'piston'), pistonFiringHz(idle));
  assert.equal(engineFrequency(jetRpm(1, 0.4), 'jet'), jetFanHz(jetRpm(1, 0.4)));
});
