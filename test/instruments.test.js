import assert from 'node:assert/strict';
import test from 'node:test';
import { trainer } from '../src/aircraft/trainer.js';
import { hornShouldPlay } from '../src/audio/stall.js';
import { parkedOnRunway } from '../src/game/spawn.js';
import { longitudinalForces } from '../src/sim/aero.js';
import {
  flapLabel,
  gearLabel,
  horizonOffset,
  isStalled,
  panelReading,
  slipOffset,
} from '../src/ui/instruments.js';
import { builtInWorld } from '../src/world/terrain.js';

test('panel labels and the horizon follow the sim state', () => {
  assert.equal(flapLabel('clean'), 'CLEAN');
  assert.equal(flapLabel('takeoff'), 'T/O');
  assert.equal(flapLabel('landing'), 'LAND');
  assert.equal(gearLabel(true), 'DOWN');
  assert.equal(gearLabel(false), 'UP');

  const state = parkedOnRunway(trainer, builtInWorld);
  const controls = {
    detent: 4,
    flaps: 'takeoff',
    gearDown: false,
    brakes: 1,
    elevatorTrim: 0.1,
    paused: false,
    camera: 'chase',
  };
  const forces = longitudinalForces(state, trainer, {
    elevator: 0,
    detent: 4,
    flaps: 'takeoff',
    gearDown: false,
  }, builtInWorld);
  const reading = panelReading(state, controls, forces, trainer);
  assert.equal(reading.detent, 4);
  assert.equal(reading.flapText, 'T/O');
  assert.equal(reading.gearText, 'UP');
  assert.equal(reading.stalled, false);
  assert.equal(reading.brakes, 1);
  assert.ok(horizonOffset(10 * Math.PI / 180, 100) > 0);
  assert.ok(horizonOffset(-10 * Math.PI / 180, 100) < 0);
  assert.ok(slipOffset(6 * Math.PI / 180, 40) > 0);
  assert.equal(slipOffset(0, 40), 0);
});

test('the stall horn follows the stall light and stays silent while paused', () => {
  assert.equal(isStalled(trainer.alphaStall, trainer.alphaStall, 30), false);
  assert.equal(isStalled(trainer.alphaStall + 3 * Math.PI / 180, trainer.alphaStall, 30), true);
  assert.equal(isStalled(trainer.alphaStall + 3 * Math.PI / 180, trainer.alphaStall, 5), false);
  assert.equal(isStalled(trainer.alphaStall - 0.01, trainer.alphaStall, 30), false);
  assert.equal(hornShouldPlay(true, false), true);
  assert.equal(hornShouldPlay(true, true), false);
  assert.equal(hornShouldPlay(false, false), false);
});
