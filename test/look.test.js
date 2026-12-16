import assert from 'node:assert/strict';
import test from 'node:test';
import { pilotEye } from '../src/render/camera.js';
import { aircraftPanels, terrainColor, treeSites } from '../src/render/mesh.js';
import { trainer } from '../src/aircraft/trainer.js';
import { complex } from '../src/aircraft/complex.js';
import { fighter } from '../src/aircraft/fighter.js';
import { jet } from '../src/aircraft/jet.js';
import { harbor } from '../src/world/airports.js';
import { generateWorld } from '../src/world/generate.js';
import { builtInWorld } from '../src/world/terrain.js';

test('harbor stays level, with water to the west and a mountain to the northeast', () => {
  assert.equal(builtInWorld.height(0, 0), harbor.elevation);
  assert.equal(builtInWorld.height(-760, 0), harbor.elevation);
  assert.ok(builtInWorld.height(0, -4500) < 0, 'western water');
  const peak = builtInWorld.height(9000, 3500);
  assert.ok(peak > 400, `peak ${peak}`);
  const snow = terrainColor(peak, 0.05, 9000, 3500);
  const grass = terrainColor(12, 0.02);
  const water = terrainColor(-20, 0, 0, -4500);
  assert.ok(water[2] > water[0] && water[2] > grass[2]);
  assert.ok(snow[0] > grass[0] && snow[1] > grass[1]);
});

test('trees stand on gentle ground and stay off the runway and the water', () => {
  const sites = treeSites(builtInWorld, { x: 0, y: 0 });
  assert.ok(sites.length > 30, `trees ${sites.length}`);
  const runway = harbor.runways[0];
  const heading = runway.heading * Math.PI / 180;
  for (const site of sites) {
    assert.ok(site.ground >= 2, site.ground);
    const dx = site.x - runway.threshold.x;
    const dy = site.y - runway.threshold.y;
    const along = dx * Math.cos(heading) + dy * Math.sin(heading);
    const across = -dx * Math.sin(heading) + dy * Math.cos(heading);
    const onPavement = along > -80 && along < runway.length + 80 && Math.abs(across) < runway.width / 2 + 40;
    assert.equal(onPavement, false);
  }
  const offshore = treeSites(builtInWorld, { x: 0, y: -6000 });
  assert.equal(offshore.length, 0);
});

test('a seeded world has one shore and a high point, and the fields stay dry', () => {
  const world = generateWorld('look');
  const peak = world.terrain.peak;
  assert.ok(world.height(peak.x, peak.y) > 150, 'peak');
  const shore = world.terrain.shore;
  function at(past, along) {
    return world.height(
      shore.cx + shore.nx * (shore.distance + past) - shore.ny * along,
      shore.cy + shore.ny * (shore.distance + past) + shore.nx * along,
    );
  }
  for (const along of [-20000, 0, 20000]) {
    assert.ok(at(4000, along) < 0, `offshore ${along}`);
    assert.ok(at(-4000, along) > 2, `inland ${along}`);
  }
  for (const airport of world.airports) {
    assert.equal(world.height(airport.position.x, airport.position.y), airport.elevation);
  }
});

test('each airplane has a canopy in chase and a windshield, glare shield, and nose in the cockpit', () => {
  for (const aircraft of [trainer, complex, jet, fighter]) {
    const chase = aircraftPanels(aircraft, 0, 'chase');
    const cockpit = aircraftPanels(aircraft, 0, 'cockpit');
    assert.ok(chase.length > cockpit.length, aircraft.id);
    let chaseMax = -Infinity;
    let cockpitMax = -Infinity;
    let canopy = false;
    let frame = false;
    let glare = false;
    for (let i = 0; i < chase.length; i += 11) {
      chaseMax = Math.max(chaseMax, chase[i]);
      const glass = chase[i + 2] < -0.7 && chase[i + 6] < 0.2 && chase[i + 8] > chase[i + 6];
      if (glass) canopy = true;
    }
    for (let i = 0; i < cockpit.length; i += 11) {
      const x = cockpit[i];
      const z = cockpit[i + 2];
      const r = cockpit[i + 6];
      const g = cockpit[i + 7];
      const b = cockpit[i + 8];
      cockpitMax = Math.max(cockpitMax, x);
      if (z < -0.85 && r > 0.09 && r < 0.14 && b > r) frame = true;
      if (z > -0.45 && z < -0.02 && r < 0.085 && g < 0.085 && b < 0.09) glare = true;
    }
    assert.equal(canopy, true, aircraft.id);
    assert.ok(chaseMax > 3, aircraft.id);
    assert.ok(cockpitMax > 2.4, `${aircraft.id} nose ${cockpitMax}`);
    assert.equal(frame, true, `${aircraft.id} frame`);
    assert.equal(glare, true, `${aircraft.id} glare`);
    const seat = pilotEye(aircraft);
    assert.equal(seat.y, 0, `${aircraft.id} centered`);
    let firewall = false;
    for (let i = 0; i < cockpit.length; i += 11) {
      if (cockpit[i + 3] < -0.5 && cockpit[i] > seat.x + 0.5) firewall = true;
    }
    assert.equal(firewall, true, `${aircraft.id} firewall`);
  }
});
