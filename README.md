# FlightSim

A browser flight simulator. The simulation runs at 120 Hz on a fixed step, and the view is WebGL2.

Phase 3 flies the trainer in trimmed cruise and shows airspeed, altitude, vertical speed, angle of attack, pitch, and elevator.

Debug keys: W and S move the elevator, Up and Down change thrust, I selects idle, T restores trim thrust, and R resets the trimmed start.

```bash
npm test
npm start
```

Then open http://127.0.0.1:8080. The page needs a static server because the game is loaded as ES modules.
