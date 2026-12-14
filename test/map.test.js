import assert from 'node:assert/strict';
import test from 'node:test';
import { labelSpot, mapBounds, project, reliefColor, terrainRaster } from '../src/ui/map.js';
import { harbor, mesa } from '../src/world/airports.js';
import { builtInWorld } from '../src/world/terrain.js';

const SIZE = 220;

function cellHeight(raster, bounds, north, east) {
  const row = Math.min(
    raster.cells - 1,
    Math.max(0, Math.floor(((bounds.maxX - north) / (bounds.maxX - bounds.minX)) * raster.cells)),
  );
  const col = Math.min(
    raster.cells - 1,
    Math.max(0, Math.floor(((east - bounds.minY) / (bounds.maxY - bounds.minY)) * raster.cells)),
  );
  return raster.heights[row * raster.cells + col];
}

test('the map is north-up and keeps every airport on the canvas', () => {
  const position = { x: 1000, y: -500 };
  const bounds = mapBounds(builtInWorld.airports, position);
  for (const airport of builtInWorld.airports) {
    const mark = project(bounds, airport.position.x, airport.position.y, SIZE);
    assert.ok(mark.x > 8 && mark.x < SIZE - 8, airport.name);
    assert.ok(mark.y > 8 && mark.y < SIZE - 8, airport.name);
  }
  const here = project(bounds, position.x, position.y, SIZE);
  const north = project(bounds, position.x + 2000, position.y, SIZE);
  const east = project(bounds, position.x, position.y + 2000, SIZE);
  assert.ok(north.y < here.y);
  assert.ok(east.x > here.x);
});

test('the relief shows the high field above the coast', () => {
  const bounds = mapBounds(builtInWorld.airports, harbor.position);
  const raster = terrainRaster(builtInWorld, bounds);
  const coast = cellHeight(raster, bounds, harbor.position.x, harbor.position.y);
  const high = cellHeight(raster, bounds, mesa.position.x, mesa.position.y);
  assert.ok(high > coast + 1000, `mesa ${high} harbor ${coast}`);
  const lowColor = reliefColor(coast, raster.low, raster.high);
  const highColor = reliefColor(high, raster.low, raster.high);
  assert.ok(highColor[0] > lowColor[0]);
  assert.ok(highColor[1] < lowColor[1]);
});

test('open water stays a strip beside the fields', () => {
  const bounds = mapBounds(builtInWorld.airports, harbor.position, 0.16, builtInWorld);
  for (const airport of builtInWorld.airports) {
    const mark = project(bounds, airport.position.x, airport.position.y, SIZE);
    assert.ok(mark.x > 8 && mark.x < SIZE - 8, airport.name);
    assert.ok(mark.y > 8 && mark.y < SIZE - 8, airport.name);
  }
  const raster = terrainRaster(builtInWorld, bounds);
  let wet = 0;
  for (const height of raster.heights) if (height < 1.5) wet += 1;
  assert.ok(wet > 0, 'the shore is still on the map');
  assert.ok(wet / raster.heights.length < 0.2, `water fraction ${wet / raster.heights.length}`);
});

test('nearby airport names do not share the same label box', () => {
  const bounds = mapBounds(builtInWorld.airports, harbor.position);
  const harborMark = project(bounds, harbor.position.x, harbor.position.y, SIZE);
  const east = builtInWorld.airports.find((airport) => airport.id === 'east');
  const eastMark = project(bounds, east.position.x, east.position.y, SIZE);
  const first = labelSpot([], 72, harborMark.x, harborMark.y, SIZE);
  const second = labelSpot([first.box], 58, eastMark.x, eastMark.y, SIZE);
  const a = first.box;
  const b = second.box;
  const hit = a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
  assert.equal(hit, false);
});
