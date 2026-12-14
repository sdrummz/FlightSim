import assert from 'node:assert/strict';
import test from 'node:test';
import {
  audioActive,
  engineFrequency,
  engineGain,
  jetRpm,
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
