# FlightSim

A browser flight simulator. The simulation runs at 120 Hz on a fixed step, and the view is WebGL2.

The trainer, the complex single, and the light jet fly from the instrument panel. S pulls the nose up and W pushes it down, like a stick. A and D roll, Q and E yaw, and those keys spring back when released. Up and Down move the thrust lever one detent at a time, from 0 through 10. F cycles flaps, G toggles retractable gear, B toggles the brakes, `[` and `]` trim, C switches the chase camera and the cockpit, P pauses, and R restarts on the runway. Until the homepage arrives, 1, 2, and 3 select the trainer, complex single, and jet, and 8, 9, and 0 select arcade, normal, and realistic. Each of those restarts the runway flight.

```bash
npm test
npm start
```

Then open http://127.0.0.1:8080. The page needs a static server because the game is loaded as ES modules.
