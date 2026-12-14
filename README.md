# FlightSim

A browser flight simulator. The simulation runs at 120 Hz on a fixed step, and the view is WebGL2.

Phase 6 draws the sky, terrain, runway, and trainer from a chase camera. The overlay still shows the flight numbers.

Debug keys: S pulls the nose up and W pushes it down, like a stick. A and D roll, Q and E yaw, F cycles flaps, B toggles the brakes, Up and Down change thrust, I selects idle, T selects full thrust, and R resets the runway start.

```bash
npm test
npm start
```

Then open http://127.0.0.1:8080. The page needs a static server because the game is loaded as ES modules.
