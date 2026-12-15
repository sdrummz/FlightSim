# FlightSim

A browser flight simulator. The simulation runs at 120 Hz on a fixed step, and the view is WebGL2.

The game opens on a homepage. Choose free flight or cross country, a difficulty, an airplane, and a world, then start. Free flight can begin on a runway or airborne and trimmed. Cross country needs two different airports. Generate new world builds a seeded world and keeps about eight recent seeds in the browser. The same seed rebuilds the same world. The built-in world has Harbor Field, North Field, the short East Strip, and high Mesa Field. Wind is set on the homepage, shown on the panel, and moves the airplane. A north-up map in the corner shows the airports and the terrain between them. Generated fields stay within a 10 minute jet leg. Each generated world has one shore, not a repeating sea. Hills, a mountain, trees, and open water sit between the built-in fields.

S pulls the nose up and W pushes it down, like a stick. A and D roll, Q and E yaw, and those keys spring back when released. Up and Down move the thrust lever one detent at a time, from 0 through 10. F cycles flaps, G toggles retractable gear, V toggles the jet speedbrake, B toggles the brakes, `[` and `]` trim, and C switches the chase camera and the cockpit. P opens the pause menu. Resume continues, Restart returns to the same spawn, and Homepage keeps the selections. R does the same restart. A gamepad flies the same actions: left stick for pitch and roll, bumpers for rudder, and triggers for the same thrust lever. The engine note is synthesized: a piston fires with the crank and lopes at idle, and a jet is a fan whine plus rush.

```bash
npm test
npm start
```

Then open http://127.0.0.1:8080. The page needs a static server because the game is loaded as ES modules.
