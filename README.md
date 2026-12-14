# FlightSim

A browser flight simulator. The simulation runs at 120 Hz on a fixed step, and the view is WebGL2.

Phase 2 drops a gravity-only brick and shows altitude, pitch, heading, and the quaternion norm.

```bash
npm test
npm start
```

Then open http://127.0.0.1:8080. The page needs a static server because the game is loaded as ES modules.
