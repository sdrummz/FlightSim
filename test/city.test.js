import assert from 'node:assert/strict';
import test from 'node:test';
import { buildCity, treeSites } from '../src/render/mesh.js';
import { createOrigin } from '../src/render/origin.js';
import {
  cityLayout,
  cityMissesRunways,
  cityToNed,
  insideCity,
} from '../src/world/city.js';
import { generateWorld } from '../src/world/generate.js';
import { builtInWorld } from '../src/world/terrain.js';

const SEEDS = ['a', 'b', 'c', '0', 'flight', 'zzzzzz', 'phase-10', 'harbor', 'look', 'kelan-reach'];

function nearestAirport(city, airports) {
  let best = Infinity;
  for (const airport of airports) {
    best = Math.min(best, Math.hypot(city.x - airport.position.x, city.y - airport.position.y));
  }
  return best;
}

test('Redford is one city on the plain, clear of every runway', () => {
  const city = builtInWorld.city;
  assert.equal(city.name, 'Redford');
  assert.equal(cityMissesRunways(city, builtInWorld.airports), true);
  assert.ok(nearestAirport(city, builtInWorld.airports) < 8000, 'close enough to fly to');
  const samples = [];
  for (const sx of [-1, 0, 1]) {
    for (const sy of [-1, 0, 1]) {
      const ned = cityToNed(city, sx * city.halfX, sy * city.halfY);
      const height = builtInWorld.height(ned.x, ned.y);
      assert.ok(height > 4, `dry ${height}`);
      samples.push(height);
    }
  }
  const span = Math.max(...samples) - Math.min(...samples);
  assert.ok(span < 12, `plain ${span}`);
});

test('the city is dense enough to read from the air and is not a second copy', () => {
  const layout = cityLayout(builtInWorld.city);
  assert.ok(layout.buildings.length > 80, `buildings ${layout.buildings.length}`);
  assert.ok(layout.roads.length > 20, `roads ${layout.roads.length}`);
  assert.equal(layout.parks.length, 4);
  const heights = layout.buildings.map((building) => building.h);
  assert.ok(Math.max(...heights) > 60, 'a tower');
  assert.ok(new Set(heights.map((height) => Math.round(height))).size > 8, 'heights vary');
  for (const building of layout.buildings) {
    assert.ok(building.lx >= -builtInWorld.city.halfX - 1);
    assert.ok(building.lx + building.w <= builtInWorld.city.halfX + 1);
    assert.ok(building.ly >= -builtInWorld.city.halfY - 1);
    assert.ok(building.ly + building.d <= builtInWorld.city.halfY + 1);
  }
});

test('generated worlds each get one city that stays off the runways and the shore', () => {
  const places = [];
  for (const seed of SEEDS) {
    const world = generateWorld(seed);
    const again = generateWorld(seed);
    assert.deepEqual(again.city, world.city, seed);
    assert.equal(cityMissesRunways(world.city, world.airports), true, seed);
    const hop = nearestAirport(world.city, world.airports);
    assert.ok(hop < 20000, `${seed} hop ${hop}`);
    const center = world.height(world.city.x, world.city.y);
    assert.ok(center > 5, `${seed} height ${center}`);
    places.push([world.city.x, world.city.y]);
  }
  const first = places[0].join(',');
  assert.ok(places.some((place) => place.join(',') !== first), 'the city is not glued to one offset');
});

test('trees stay out of the city and the mesh has roofs that face the sky', () => {
  const city = builtInWorld.city;
  const sites = treeSites(builtInWorld, { x: city.x, y: city.y }, 1200, 80);
  for (const site of sites) assert.equal(insideCity(city, site.x, site.y, 0), false);
  const mesh = buildCity(builtInWorld, createOrigin({ x: city.x, y: city.y, z: -30 }));
  assert.ok(mesh.vertices.length > 1000);
  assert.ok(mesh.vertices.length / 11 < 14000, `verts ${mesh.vertices.length / 11}`);
  let roofs = 0;
  let roofUp = 0;
  for (let i = 0; i < mesh.vertices.length; i += 11) {
    if (Math.abs(mesh.vertices[i + 9] - 2) > 0.01) continue;
    roofs += 1;
    if (mesh.vertices[i + 4] > 0.5) roofUp += 1;
  }
  assert.ok(roofs > 100, `roofs ${roofs}`);
  assert.equal(roofUp, roofs);
});
