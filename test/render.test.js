import assert from 'node:assert/strict';
import test from 'node:test';
import { trainer } from '../src/aircraft/trainer.js';
import { parkedOnRunway } from '../src/game/spawn.js';
import { fromAxisAngle, multiply } from '../src/math/quat.js';
import { chaseTarget, cockpitTarget } from '../src/render/camera.js';
import { buildTerrain, runwayCorners, terrainColor, trainerPanels } from '../src/render/mesh.js';
import { createOrigin, nedToRender, rebaseOrigin, relativeNed } from '../src/render/origin.js';
import { builtInWorld } from '../src/world/terrain.js';

test('render origin recenters when the aircraft is far away and keeps relative spacing', () => {
  const start = createOrigin({ x: 0, y: 0, z: 0 });
  const near = rebaseOrigin(start, { x: 40, y: 10, z: -12 });
  assert.equal(near, start);

  const far = { x: 12000, y: 4000, z: -800 };
  const origin = rebaseOrigin(start, far);
  assert.deepEqual(origin, far);
  const other = { x: 12010, y: 4004, z: -798 };
  const a = relativeNed(far, origin);
  const b = relativeNed(other, origin);
  assert.ok(Math.hypot(a.x, a.y, a.z) < 1e-9);
  assert.equal(b.x - a.x, 10);
  assert.equal(b.y - a.y, 4);
  assert.equal(b.z - a.z, 2);

  const rendered = nedToRender(other, origin);
  assert.ok(Math.abs(rendered.x - 4) < 1e-9);
  assert.ok(Math.abs(rendered.y + 2) < 1e-9);
  assert.ok(Math.abs(rendered.z + 10) < 1e-9);
});

test('the runway points down its true heading', () => {
  const runway = builtInWorld.airports[0].runways[0];
  const north = runwayCorners(runway);
  const alongNorth = {
    x: north.corners[3].x - north.corners[0].x,
    y: north.corners[3].y - north.corners[0].y,
  };
  assert.ok(alongNorth.x > 1500);
  assert.ok(Math.abs(alongNorth.y) < 1e-6);

  const east = runwayCorners({ ...runway, heading: 90 });
  const alongEast = {
    x: east.corners[3].x - east.corners[0].x,
    y: east.corners[3].y - east.corners[0].y,
  };
  assert.ok(Math.abs(alongEast.x) < 1e-6);
  assert.ok(alongEast.y > 1500);
});

test('the chase camera sits behind the velocity and looks ahead of the nose', () => {
  const state = parkedOnRunway(trainer, builtInWorld);
  state.velocity = { x: 40, y: 0, z: 0 };
  const target = chaseTarget(state);
  assert.ok(target.position.x < state.position.x - 10);
  assert.ok(target.look.x > state.position.x + 8);
  assert.ok(target.behind.x > 0.9);
});

test('a banked airplane tilts the chase camera with it', () => {
  const state = parkedOnRunway(trainer, builtInWorld);
  const level = chaseTarget(state);
  state.attitude = multiply(state.attitude, fromAxisAngle({ x: 1, y: 0, z: 0 }, 25 * Math.PI / 180));
  const banked = chaseTarget(state);
  assert.ok(Math.abs(level.up.y) < 0.05);
  assert.ok(Math.abs(banked.up.y) > 0.2, `banked up east ${banked.up.y}`);
});

test('the cockpit eye looks forward and the nose is hidden', () => {
  const state = parkedOnRunway(trainer, builtInWorld);
  const eye = cockpitTarget(state);
  assert.ok(eye.position.x > state.position.x + 0.4);
  assert.ok(eye.look.x > eye.position.x + 10);
  assert.ok(eye.position.z < state.position.z);

  let chaseMax = -Infinity;
  let cockpitMax = -Infinity;
  const chase = trainerPanels(0, 'chase');
  const cockpit = trainerPanels(0, 'cockpit');
  for (let i = 0; i < chase.length; i += 11) chaseMax = Math.max(chaseMax, chase[i]);
  for (let i = 0; i < cockpit.length; i += 11) cockpitMax = Math.max(cockpitMax, cockpit[i]);
  assert.ok(chaseMax > 3);
  assert.ok(cockpitMax < 1.2);
  assert.ok(cockpit.length > 0);
});

test('terrain mesh samples follow the height function and change color with height', () => {
  const origin = createOrigin({ x: -760, y: 0, z: -13 });
  const mesh = buildTerrain(builtInWorld, { x: -760, y: 0 }, origin, 100, 50);
  assert.ok(mesh.vertices.length > 0);
  assert.ok(mesh.indices.length > 0);
  const low = terrainColor(12, 0.02);
  const high = terrainColor(36, 0.02);
  const steep = terrainColor(12, 0.8);
  assert.notDeepEqual(low, high);
  assert.notDeepEqual(low, steep);

  const x = mesh.center.x;
  const y = mesh.center.y;
  const rendered = nedToRender({ x, y, z: -builtInWorld.height(x, y) }, origin);
  let found = false;
  for (let i = 0; i < mesh.vertices.length; i += 11) {
    if (Math.abs(mesh.vertices[i] - rendered.x) < 1e-3
      && Math.abs(mesh.vertices[i + 1] - rendered.y) < 1e-3
      && Math.abs(mesh.vertices[i + 2] - rendered.z) < 1e-3) {
      found = true;
      break;
    }
  }
  assert.equal(found, true);
});
