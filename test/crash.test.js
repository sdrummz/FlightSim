import assert from 'node:assert/strict';
import test from 'node:test';
import { impactMix } from '../src/audio/impact.js';
import { advanceCrash, CRASH_BEAT, crashSentence, groundImpact } from '../src/game/crash.js';
import { createSession } from '../src/game/session.js';
import { crashFlash, crashShake, dustBurst } from '../src/render/impact.js';
import { builtInWorld } from '../src/world/terrain.js';

test('only a ground hit takes the impact beat', () => {
  assert.equal(groundImpact('descent rate'), true);
  assert.equal(groundImpact('wing strike'), true);
  assert.equal(groundImpact('overspeed'), false);
  assert.equal(groundImpact('overstress'), false);
  assert.equal(crashSentence('descent rate'), 'Hit the ground too hard.');
  assert.equal(crashSentence('wing strike'), 'A wing hit the ground.');
});

test('the beat ends on the crash card and does not restart', () => {
  const session = createSession(builtInWorld);
  session.phase = 'crashing';
  session.crash = { reason: 'descent rate', age: 0 };
  advanceCrash(session, 0.4);
  assert.equal(session.phase, 'crashing');
  assert.ok(Math.abs(session.crash.age - 0.1) < 1e-9);
  const before = session.crash.age;
  advanceCrash(session, 10);
  assert.equal(session.phase, 'crashing');
  assert.ok(session.crash.age - before <= 0.1);
  while (session.phase === 'crashing') advanceCrash(session, 0.1);
  assert.equal(session.phase, 'report');
  assert.ok(session.crash.age >= CRASH_BEAT);
  assert.ok(session.crash.age < CRASH_BEAT + 0.11);
});

test('the impact is loudest at the hit and then falls away', () => {
  const hit = impactMix(0.02, 'descent rate');
  const later = impactMix(0.4, 'descent rate');
  assert.ok(hit.thud > later.thud);
  assert.ok(hit.body > later.body);
  assert.ok(hit.crack > later.crack);
  const wing = impactMix(0.02, 'wing strike');
  assert.ok(wing.crack > hit.crack);
  assert.equal(impactMix(-1).thud, 0);

  const kick = crashShake(0.01);
  assert.ok(kick.z < -0.3);
  assert.ok(Math.hypot(crashShake(1.4).x, crashShake(1.4).y, crashShake(1.4).z) < 0.05);
  assert.ok(crashFlash(0.04) > 0.4);
  assert.ok(crashFlash(1.2) < crashFlash(0.04) * 0.15);

  const born = dustBurst(0.05);
  const grown = dustBurst(0.6);
  assert.equal(born.length, 8);
  assert.ok(grown[0].radius > born[0].radius);
  assert.ok(grown[0].alpha < dustBurst(0.15)[0].alpha);
  assert.equal(dustBurst(3).length, 0);
});
