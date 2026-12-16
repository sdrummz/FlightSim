---
name: FlightSim
overview: Browser flight simulator with a realistic 6-degree-of-freedom flight model, three fidelity modes, a homepage, and free-flight and cross-country modes. Phases 1 through 11 are delivered: the simulation clock, the WebGL2 view, a gravity-only rigid body, longitudinal flight with trim, six-degree flight with flaps, takeoff and landing on the runway, the visible airplane, flight from the keyboard and instrument panel, three airplanes at three difficulties, the homepage with free flight and cross-country, seeded worlds, wind, engine and wind sound, and the gamepad. Phase 11 is the last numbered phase.
todos:
  - id: phase-1-repo
    content: Create the FlightSim project, local git history, and GitHub remote
    status: completed
  - id: phase-1-loop
    content: Add a 120 Hz fixed-step simulation loop with a clamped frame time
    status: completed
  - id: phase-1-math
    content: Add vector and quaternion math with unit tests
    status: completed
  - id: phase-1-webgl
    content: Open a WebGL2 canvas, clear it to a sky color, and show the sim-step counter
    status: completed
  - id: phase-1-serve
    content: Serve ES modules from a local static server and run tests with node --test
    status: completed
  - id: phase-2-fall
    content: Integrate a gravity-only rigid body and pass the free-fall and attitude tests
    status: completed
  - id: phase-3-longitudinal
    content: Add atmosphere, lift, drag, pitching moment, piston thrust, and the trim solver
    status: completed
  - id: phase-4-sixdof
    content: Add lateral coefficients, aileron, rudder, and the three flap settings
    status: completed
  - id: phase-5-ground
    content: Add terrain height, gear springs, brakes, steering, and landing telemetry
    status: completed
  - id: phase-6-see
    content: Draw sky, terrain, runway, trainer mesh, and a chase camera
    status: completed
  - id: phase-7-controls
    content: Implement the keyboard, thrust detents, flaps, gear, trim, cameras, and instruments
    status: completed
  - id: phase-8-aircraft
    content: Add the complex single and light jet, plus arcade and realistic fidelity
    status: completed
  - id: phase-9-homepage
    content: Add the homepage, pause menu, free flight, and cross-country on the built-in world
    status: completed
  - id: phase-10-worlds
    content: Generate seeded worlds, keep recent seeds, and fly them from the homepage
    status: completed
  - id: phase-11-wind
    content: Add session wind, engine and wind audio, and gamepad input
    status: completed
isProject: false
---

# FlightSim engineering plan

This is the working plan for the browser flight simulator in `/Users/scott/Documents/Projects/FlightSim`. The GitHub remote is `git@github.com:sdrummz/FlightSim.git`, and `main` tracks `origin/main`.

The game is cartoonish to look at and serious to fly. Graphics stay simple. The flight model is a genuine rigid-body airplane, and the challenge comes from handling, stall, landing, and airplane type. Difficulty is three ways of evaluating that same model: arcade, normal, and realistic.

A later worker can start from this file alone. Phases 1 through 11 are done. Phase 11 is the last numbered phase. What remains is the later list at the end of that phase: turbulence, another airplane, a mouse yoke, a navigation sketch, real airport coordinates, and a WebGPU renderer.

## What Phase 1 delivered

Phase 1 is the foundation: an empty game that ticks. The implementation notes called this first slice Phase 0. This plan numbers that delivered slice as Phase 1, matching the request to mark phase 1 completed.

Delivered on `main`:

- A local git repository in `Documents/Projects/FlightSim`, pushed to `github.com/sdrummz/FlightSim`. The GitHub repository had started with its own empty history (a README that was then deleted). Those commits were merged so the local work and the remote share one `main`.
- `index.html`: a full-window canvas and a module script.
- `src/loop.js`: `requestAnimationFrame`, frame time clamped to 0.1 s, fixed steps of 1/120 s, leftover time carried to the next frame. The simulation step is still empty. The step counter advances.
- `src/main.js`: a WebGL2 context, resized to the canvas, cleared to a sky color. If WebGL2 is missing, the page shows a plain message. A status line shows `sim steps` and that count increases while the page runs.
- `src/math/vec3.js`: add, subtract, scale, dot, cross, length, normalize.
- `src/math/quat.js`: identity, normalize, multiply, axis-angle, rotate, conjugate. Quaternions are Hamilton products, scalar first.
- `tools/serve.js`: a local static server with no dependencies, bound to `127.0.0.1:8080`. ES modules need this server. Opening the file directly will not load them.
- `package.json`: `"type": "module"`, `npm test` runs `node --test`, `npm start` runs the server. There are no runtime or development packages.
- `test/math.test.js`: right-hand cross product, normalize, a +90° rotation about Y taking +X to −Z, and a unit norm after multiply.
- `test/loop.test.js`: one fixed step, a stalled frame clamped before stepping, and leftover time carried forward.
- Seven tests passed when this slice was checked. The page was opened at `http://127.0.0.1:8080` and the step counter advanced.
- `README.md` describes how to run the tests and the server.

Not delivered yet: lateral aerodynamics, terrain, instruments, the homepage, and controls.

## What Phase 2 delivered

Phase 2 is a brick that falls. Gravity is the only force. There is no aerodynamics.

- `src/sim/state.js`: position in NED meters, body velocity, attitude quaternion, body rates, mass, and diagonal inertia.
- `src/sim/frames.js`: body-to-NED and NED-to-body conversions, altitude, pitch, and heading. Altitude is the negation of the down position. Heading is zero at north and increases toward east. Pitch is positive when the nose is above the horizon.
- `src/sim/eom.js`: conventions comment, gravity `(0, 0, +g)` in NED, and a pure derivative. Forces other than gravity stay zero.
- `src/sim/integrate.js`: semi-implicit Euler at the fixed step. Angular velocity updates first, velocity uses the new rates, then the quaternion and position use the new velocity. The quaternion is normalized every step.
- `src/main.js` steps the brick and writes altitude, altitude lost, `½ g t²`, pitch, heading, and the quaternion norm on the page. The drop restarts every 4 seconds of simulation time.
- `test/fall.test.js`: frame round trip, free fall from rest for 2 seconds within a fraction of a percent of `½ g t²`, a pitched brick that keeps its attitude, a pitched brick with pitch rate that matches the same attitude integration, identity attitude with positive pitch rate raising the nose to 10°, positive yaw increasing heading from north toward east, and a unit quaternion norm.
- Inertia is the diagonal body tensor. A pure pitch or yaw rate stays constant, which is the case the quaternion check holds.
- The position step rotates the new body velocity by the attitude after that step's quaternion update.

## What Phase 3 delivered

Phase 3 is longitudinal flight and trim for the trainer. Roll and yaw moments stay zero.

- `src/sim/atmosphere.js`: International Standard Atmosphere. Sea-level density is 1.225 kg/m³. The density ratio at 5,000 ft is about 0.86. Geometric altitude is used as the atmosphere height.
- `src/aircraft/trainer.js`: trainer mass, inertia, wing geometry, and longitudinal coefficients. Positive elevator is stick back.
- `src/sim/aero.js`: airflow, lift, drag, pitching moment, stall falloff, and the body-axis force rotation. At zero angle of attack, `X = −D` and `Z = −L`.
- `src/sim/propulsion.js`: piston thrust that is full at zero speed, fades with speed, and scales with density ratio to the 0.7 power. A debug thrust fraction is used until the lever exists. Detent 0 is zero thrust.
- `src/sim/eom.js`: aerodynamic force and pitching moment are added when an aircraft is supplied. Without an aircraft, the body stays gravity-only, so the Phase 2 fall checks still hold.
- `src/sim/trim.js`: wings-level trim at a target speed. It solves angle of attack and elevator, uses the continuous thrust that holds that speed, and reports the nearest 0–10 detent.
- `src/main.js`: the trainer starts in trimmed cruise near 8,000 ft and 120 knots. The overlay shows airspeed, altitude, vertical speed, angle of attack, pitch, and elevator. Debug keys move elevator and thrust until Phase 7.
- `test/atmosphere.test.js` and `test/longitudinal.test.js`: ISA densities, force direction at zero alpha, trimmed cruise within 5%, idle descent, pitch-pulse recovery, stall speed within 3 knots, and phugoid period near `π √2 · V / g`.
- Cruise trim uses continuous thrust so the hold is not limited by detent steps. The nearest detent is still computed.
- The measured phugoid period is about 1.21 times `π √2 · V / g` and scales with speed. The check accepts a neighborhood from 0.7 to 1.35 of that period.
- Clean `CLmax` is 1.48, chosen so the slow level deceleration stalls within 3 knots of 53 knots.
- Ground effect waits for terrain height in Phase 5. Flap increments exist on the trainer data and stay at the clean setting until Phase 4.

## What Phase 4 delivered

Phase 4 flies the trainer in six degrees of freedom. Aileron, rudder, and the three flap settings are in the force build.

- `src/aircraft/trainer.js`: lateral coefficients, and flap increments for lift, drag, and pitching moment. Landing flap lift is 0.32, which puts landing stall speed near 48 knots.
- `src/sim/aero.js`: sideslip, side force, roll moment, and yaw moment. Positive aileron rolls right. Positive rudder yaws the nose right. Adverse yaw applies in normal mode.
- `src/sim/flaps.js`: flap cycle clean, takeoff, landing, then clean again.
- `src/sim/fidelity.js`: arcade, normal, and realistic flags. Only normal is tuned. Ground effect is flagged for normal and realistic, and the force itself waits for terrain height in Phase 5.
- `src/sim/frames.js`: bank angle, positive when the right wing is down.
- `src/sim/trim.js`: the trim solver accepts a flap setting and still finds a landing-configuration trim.
- `src/main.js`: the overlay shows bank, sideslip, aileron, rudder, and flaps. Debug keys A and D roll, Q and E yaw, and F cycles flaps.
- `test/sixdof.test.js`: right roll rolls right, nose-up raises the nose, right rudder yaws right, a released sideslip returns toward wings-level, landing flaps lower the stall speed and pitch the nose down with the negative moment coefficient, landing trim converges, and the flap cycle matches the lift increments.
- Stall angle stays the clean angle of attack. Flaps lower stall speed by raising the lift coefficient at that angle.
- Gear drag stays in the clean drag model. Gear retraction is a later control.

## What Phase 5 delivered

Phase 5 adds the ground. The trainer can sit on the runway, take off, and land, and the numbers stay on the overlay.

- `src/world/terrain.js` and `src/world/airports.js`: a height function of summed hills, blended flat on the Harbor Field pad, and one level runway. Heading is 0, length is 1600 m, and elevation is 12 m. The other built-in airports wait until later.
- `src/sim/ground.js`: three vertical spring-dampers. Stiffness puts a parked trainer about 7.5 cm into the springs. Damping is near critical. Brakes add main-wheel friction. Nosewheel steering follows the rudder at taxi speed.
- `src/sim/aero.js`: ground effect reduces induced drag and adds a small lift increment in normal and realistic mode. The factor approaches free air above about one wingspan.
- `src/game/landing.js`: weight on wheels, liftoff, and the landing report from the first main-gear contact. The report includes centerline offset, heading error, descent rate, speed versus 1.3 times landing stall speed, nosewheel-first contact, and runway remaining.
- A descent rate past 1200 ft/min on first gear contact is a crash in normal mode. Wing contact with the ground is also a crash. The trainer ignores load-factor crashes.
- `src/game/spawn.js`: a parked runway start and an approach start used by the landing checks.
- `src/main.js`: the trainer starts parked on the runway. The overlay shows gear normal force, compression, weight on wheels, and the landing report. Debug key B toggles the brakes, and T selects full thrust.
- `test/ground.test.js`: parked normal force matches weight, idle with brakes released stays on the terrain, the takeoff ground roll is in the trainer neighborhood, a stabilized approach fills the landing report, a 2000 ft/min arrival crashes, and ground effect is checked near the ground and above one wingspan.
- The measured takeoff ground roll is about 255 m.

## What Phase 6 delivered

Phase 6 draws the airplane and the airport. The Phase 5 flight can be flown visually.

- `src/render/scene.js`: sky gradient from view direction and altitude, terrain, runway, blob shadow, and the trainer. Fog is applied in the fragment shader. Lighting is one directional sun plus a hemisphere of ambient light.
- `src/render/mesh.js`: terrain mesh from the height function, colored by height and slope. The runway quad follows the runway heading, and the centerline is drawn in the shader. The trainer is built from boxes, wing panels, and a prop disc.
- `src/render/camera.js`: chase camera damped behind the velocity vector, looking slightly ahead of the nose. Camera up follows the aircraft, so the horizon banks with the airplane.
- `src/render/origin.js`: positions are uploaded relative to a double-precision origin. The origin recenters when the aircraft is more than 1500 m away. Render space is east, up, and south.
- Terrain is a grid around the aircraft, rebuilt when the aircraft moves about 280 m or when the origin recenters.
- `src/main.js`: the page draws the scene and keeps the flight overlay. S pulls the nose up and W pushes it down, like a stick. Positive elevator is still stick back.
- `test/render.test.js`: origin rebasing keeps relative spacing, runway heading 0 runs north and heading 90 runs east, the chase camera sits behind the velocity and looks ahead of the nose, a banked airplane tilts the camera, and terrain samples match the height function.
- The cockpit camera waits for Phase 7. Water is not a separate mesh.

## What Phase 7 delivered

Phase 7 replaces the debug keys with the flight keyboard and a panel you can fly from. S still pulls the nose up and W still pushes it down.

- `src/input/keyboard.js`: the key table runs on the simulation clock, and the browser's key repeat is ignored. Attitude keys move toward full deflection at 2.5 units per second and spring back at 4. If both keys of a pair are held, that axis stays put. Thrust is eleven detents, 0 through 10. A tap moves one. Holding moves one immediately, then one more every 0.12 seconds. Flaps cycle clean, takeoff, landing. Trim steps by 0.05 and stays. C switches chase and cockpit. P pauses. G does nothing on the trainer because its gear is fixed.
- B toggles the brakes. The key table has no brake key, and the runway start is parked with the brakes set, so takeoff needs a release. R restarts that same runway spawn. The full pause menu, including Restart, waits for Phase 9.
- `src/ui/instruments.js`: one canvas along the bottom. Attitude indicator, airspeed, altitude, vertical speed, heading, slip ball, thrust 0–10, flaps as CLEAN, T/O, or LAND, gear, brakes, trim, and the stall light. The drawing reads sim state only.
- `src/audio/stall.js`: a square-wave horn while the stall light is on. It is silent while paused. The light and the horn require stall angle of attack and at least 12 m/s, so a parked airplane does not chatter when the flow angle is undefined.
- The cockpit camera sits at the pilot eye and looks forward. The fuselage, nose, propeller, and gear are hidden. The wings and tail stay.
- A paused frame throws away its time instead of storing it, so resume does not catch up. Sound stops with the pause.

## What Phase 8 delivered

Phase 8 adds the complex single and the light jet, and turns arcade and realistic into switches on the same force build. S still pulls the nose up and W still pushes it down.

- `src/aircraft/complex.js` and `src/aircraft/jet.js` are data. The complex single is about 1,450 kg, stalls near 62 knots clean and 55 knots with landing flaps, and cruises near 165 knots. The jet is about 4,600 kg, stalls near 95 and 85 knots, and cruises near 340 knots. Both have retractable gear. The jet's engines lag the detent by about 1.7 seconds in realistic mode only. The speedbrake stays out until Phase 11. Modest gear drag is included, because the key table already says extended gear adds drag.
- Cruise trim for a retractable airplane is flown with the gear up. Landing-flap stall checks use the landing flap setting and the gear down.
- Arcade clamps the stall instead of breaking, adds pitch damping, pulls sideslip toward zero, turns adverse yaw and ground effect off, softens the gear, and loses less thrust with altitude. Normal is unchanged. Realistic uses the same stall with a firmer nose-down break, adds prop torque, P-factor, slipstream, and gyroscopics on the piston airplanes, lags jet thrust, integrates with Heun, crashes on overspeed and over-G, and treats a descent steeper than about 800 ft/min as a crash. The trainer still ignores G.
- `airborneTrimmed` spawns through the trim solver and sets the jet's spool to that thrust, so an airborne jet does not start at idle thrust. The runway start still begins unspooled.
- The page has no homepage yet. Keys 1, 2, and 3 select the trainer, complex single, and jet. Keys 8, 9, and 0 select arcade, normal, and realistic. Each selection restarts the runway flight, because difficulty does not change in the air. The status line shows the airplane and the mode. The three meshes are different: cream and blue with a prop, white and green with a prop, and a longer gray jet with an orange tail and no prop.

## What Phase 9 delivered

Phase 9 opens on a homepage and keeps the WebGL view hidden until Start. S still pulls the nose up and W still pushes it down.

- The homepage asks for mode, difficulty, airplane, and world. Free flight then asks for an airport and either **On the runway** or **Airborne, trimmed**. Cross country asks for a departure and a destination, and Start stays disabled until those airports differ. Generate new world is on the page and disabled. The built-in world is the only world that can be selected.
- The built-in world now has North Field, about 8 nm north of Harbor Field, so a cross-country has two airports. The high field and the short runway are still later work. Every runway is drawn, and a landing report uses the runway under the airplane.
- `src/game/session.js` owns the choices, the spawn, the calm wind reading, the fuel policy, and the state machine: home, flying, paused, report. P opens the pause menu. Resume continues, and a paused frame still throws its time away. Restart and R return to the same spawn. Homepage discards the flight and keeps the selections. Retry on the report starts that same flight again.
- Cross-country shows bearing and distance on the panel and the status line. The approach gate is inside 5 nm of the destination, below 450 m above the field, at least 8 m up, and within 30° of the runway heading. Climbing back above that altitude resets the gate. The first main-gear contact after the gate fills the landing report. A landing away from that gate does not end the trip. Free flight has no score and no win: a landing there leaves you in the flight.
- Arcade turns the report into a 0–100 score with wide bands. Normal shows pass or fail. Realistic also fails a runway excursion or a stall on short final. A crash card shows the reason from the simulation.
- Realistic cross-country burns fuel. The capacity is 12% of the airplane's mass, the reserve is 20% of that, and the briefing checks the trip against a 90 minute cruise endurance. Arcade and normal leave the weight alone. The wind line says calm. The wind does not push the airplane yet.

## What Phase 10 delivered

Phase 10 turns Generate new world on. The built-in world is still the automated-test world: Harbor Field and North Field, unchanged.

- `src/world/generate.js` is a pure function of the seed string. It hashes the seed, draws four sine-hill terms, assigns the four roles, then places the airports. The same seed rebuilds the same names, airports, and height samples.
- Each generated world has four airports. One runway is at least 5,000 ft, one is at most 3,000 ft, the field elevations differ by at least 2,000 ft, and the runway orientations are not all within 20° of each other. Every pair is 15 to 80 nm apart, inside a region about 200 nm across. A flat pad is stamped into the height function so each runway is level.
- Names come from syllable lists in that file. A short blocklist redraws a word that would contain a slur. The seed is shown on the homepage and in the briefing, with each airport's elevation, heading, and length, and the distance spread between airports.
- About eight recent seeds are kept in `localStorage` under `flightsim.recentWorlds`. Choosing one rebuilds that world. Returning from a flight keeps the same world selected, so Start flies that seed again. A reload restores the list and opens on the built-in world.
- The scene reads the world in use at draw time and rebuilds the terrain when that world changes. The flight step uses the same world.
- A realistic jet on a short runway, or on the high field, gets a briefing warning and can still start.

Judgment calls, so the next phase does not undo them:

- The high field and the short runway on the built-in world are still Phase 11. Generated worlds carry those roles for now.
- Every generated runway is 30 m wide, matching the built-in runways, so the centerline shader can keep one half-width.
- Placement tries rejection sampling first. If a seed cannot place four points, it falls back to a jittered diamond and then a fixed diamond that still meets the separation rules, so generation does not fail.
- Heading spread is measured on runway orientation modulo 180, so opposite ends of the same alignment count as the same direction.
- The high airport is a flat pad blended in over about 2.2 km, so the runway stays level. The ground between fields is no longer only the small Phase 10 hills: see the view follow-on.
- The far plane is 22 km, with a coarse mesh out to 14 km, so the built-in fields and the mountains between them can be seen. A generated destination can be up to 55 nm away, so it is still not drawn until the camera is within the far plane.
- Wind is still calm and does not push the airplane.

## What Phase 11 delivered

Phase 11 is the last numbered phase. Wind pushes the airplane, the built-in world has its short runway and its high runway, and the keyboard and a gamepad fly the same thrust lever.

- The homepage takes wind direction and speed. The briefing and the panel show them. Direction is where the wind comes from, and the flight model subtracts that air-mass velocity before it computes angle of attack and sideslip. Holding the runway heading in a crosswind drifts off the centerline. Crabbing into the wind takes the sideslip out. Realistic mode also yaws the nose into the wind on the ground. Arcade and normal do not add that extra ground moment.
- East Strip is an 800 m runway on heading 090, about 6 nm east of Harbor Field. Mesa Field is at 8,000 ft on heading 220. Harbor Field and North Field are unchanged, and a realistic trainer takeoff at Mesa Field is clearly longer than the same takeoff at Harbor Field.
- Retractable gear drag was already in the complex single and the jet. This phase locks that in. V toggles a drag increment on the jet only. The trainer ignores it.
- A standard gamepad maps onto the same actions. The left stick is pitch and roll, back is nose up, the bumpers are rudder, and the triggers step detents 0 through 10.
- Engine tone follows piston RPM or jet spool, and a generated wind noise follows airspeed. Both are silent on the homepage, while paused, and after the flight ends. `PHYSICS.md` records the axis conventions, the pilot-intent signs, and the tuning checklist.

Still later, and not part of a numbered phase: Dryden turbulence in realistic mode, another airplane, a mouse yoke, a navigation sketch, real airport coordinates, and a WebGPU renderer. Multiplayer, ATC, weather radar, icing, a glass cockpit, VR, and phone touch stay out of scope.

## Decisions

**Simulation.** Double precision, flat earth, north-east-down. Body axes are x forward, y right, z down. Internal units are SI: meters, seconds, newtons, kilograms, radians. The panel shows knots, feet, feet per minute, and degrees. Flight-model numbers stay float64. The renderer subtracts a double-precision camera origin before uploading float32 positions, so the airplane does not jitter as it flies away from the world origin. The origin recenters when the aircraft is far from it.

**Graphics.** A purpose-built WebGL2 renderer. The scene is a fixed set of meshes: sky, terrain, water, runways, one airplane. Physics stays on the CPU. `draw(simState)` is the seam, which leaves room for a WebGPU backend later without touching the flight model. The art style is simple, and the hard part of the project is the flight model, so the draw code lives in the repo. Three.js is not used.

**Stack.** ES modules, no bundler, no runtime packages. Vectors, quaternions, and matrices live in `src/math` and are checked by tests. Tests use Node's built-in runner. Instruments are a 2D canvas over the WebGL view. Engine and wind sounds come from the Web Audio API, with no audio files. Do not add npm dependencies. Build small local utilities instead.

**World.** A fictional region about 200 nautical miles across, produced by a height function plus airport records. The built-in world is a fixed seed plus a hand-checked airport layout. A generated world uses the same record shape. The simulator only asks the world for height at a point and for runway records, so real airport data can replace these records later.

**First playable.** One airplane, normal physics, free flight, a visible world, and a real takeoff and landing. Arcade, realistic, the other airplanes, the homepage flow, and cross-country are added on that core.

**Out of scope until that is fun.** Multiplayer, ATC, weather radar, icing, failures beyond an overstress or crash message, a glass cockpit, VR, and phone touch controls.

**Later, only after the Phase 11 flight is worth practicing.** Dryden turbulence in realistic mode, another airplane (a glider is the cleanest next lesson), a mouse yoke, and a simple navigation sketch. Real airport coordinates can drop into the same airport records. A WebGPU renderer is a swap behind `draw`, and only after the WebGL2 scene is pleasant.

## Architecture

```mermaid
flowchart TD
  home[Homepage] --> session[Session]
  keys[Keyboard and gamepad] --> session
  session --> sim[Flight step 120 Hz]
  world[Terrain and runways] --> sim
  sim --> session
  session --> gl[WebGL2 scene]
  session --> panel[Instrument canvas]
  session --> audio[Web Audio]
```

One frame does no physics of its own. It only spends accumulated time in fixed steps. `src/loop.js` already does that accumulation.

```mermaid
flowchart LR
  frame[Animation frame] --> acc[Accumulator]
  acc --> step[Step 1/120 s]
  step --> deriv[Forces and moments]
  deriv --> integ[Integrate rigid body]
  integ --> step
  step --> draw[Render and panel]
```

Intended module layout. Files that exist today are `index.html`, `src/main.js`, `src/loop.js`, `src/math/vec3.js`, `src/math/quat.js`, `src/sim/state.js`, `src/sim/frames.js`, `src/sim/eom.js`, `src/sim/integrate.js`, `src/sim/atmosphere.js`, `src/sim/aero.js`, `src/sim/propulsion.js`, `src/sim/trim.js`, `src/aircraft/trainer.js`, `tools/serve.js`, and the tests.

```text
index.html
src/main.js
src/loop.js
src/math/vec3.js
src/math/quat.js
src/math/mat3.js
src/sim/atmosphere.js
src/sim/aero.js
src/sim/propulsion.js
src/sim/ground.js
src/sim/eom.js
src/sim/integrate.js
src/sim/trim.js
src/sim/fidelity.js
src/aircraft/trainer.js
src/aircraft/complex.js
src/aircraft/jet.js
src/world/terrain.js
src/world/airports.js
src/world/generate.js
src/game/session.js
src/game/free-flight.js
src/game/cross-country.js
src/game/landing.js
src/render/context.js
src/render/scene.js
src/render/camera.js
src/input/keyboard.js
src/input/gamepad.js
src/ui/menu.js
src/ui/instruments.js
src/audio/synth.js
test/*.test.js
```

`eom.js` starts with a short conventions comment: frame names, quaternion meaning, and control signs. Later bugs tend to be a broken convention.

## Flight model

State:

- Position in NED, meters, relative to the double-precision origin
- Velocity in body axes, m/s
- Attitude quaternion that rotates body vectors into NED
- Angular velocity in body axes, rad/s, as roll p, pitch q, yaw r
- Control positions, throttle detent, flaps, brakes, elevator trim
- Fuel mass, engine spool or RPM

The derivative is a pure function: `deriv(state, inputs, world) → rates`. Tests call it directly.

**Atmosphere.** International Standard Atmosphere through the tropopause at 11 km. Sea-level density is 1.225 kg/m³. Temperature, pressure, and density are functions of geometric altitude. Wind is a steady NED vector on the session. Turbulence waits until after the flight is worth practicing, and then only in realistic mode.

**Airflow.** Subtract wind, rotate into body axes, then:

- Airspeed `V`
- Angle of attack `α = atan2(w, u)`
- Sideslip `β = atan2(v, hypot(u, w))`
- Dynamic pressure `q̄ = ½ ρ V²`

**Coefficients.** Longitudinal forces and moments are implemented and trimmed before any lateral code is added.

Lift, drag, and side force use wind-axis coefficients. Body-axis forces, with x forward and z down, are:

```text
X =  L sin α − D cos α
Y =  Y_side
Z = −L cos α − D sin α
```

At `α = 0` this is `X = −D` and `Z = −L`. A unit test locks that in.

Coefficient set for normal mode:

```text
CL = CL0 + CLα·α + CLδe·δe + CLδf·δf + CLq·q̂
CD = CD0 + K·CL² + CD_flap + CD_gear
CY = CYβ·β + CYδr·δr

Cl = Clβ·β + Clδa·δa + Clδr·δr + Clp·p̂ + Clr·r̂
Cm = Cm0 + Cmα·α + Cmδe·δe + Cmδf·δf + Cmq·q̂
Cn = Cnβ·β + Cnδa·δa + Cnδr·δr + Cnp·p̂ + Cnr·r̂

p̂ = p·b / (2V),   q̂ = q·c̄ / (2V),   r̂ = r·b / (2V)
```

`S`, `b`, and `c̄` are wing area, span, and mean chord. Moments are `q̄ S b Cl`, `q̄ S c̄ Cm`, and `q̄ S b Cn`.

**Control signs, stored as pilot intent.** Positive pitch command is stick back, or S, and must pitch the nose up. W pushes the stick forward and pitches the nose down. Positive roll command is stick right, or D, and must roll right. Positive rudder, or E, must yaw the nose right. Textbook surface-deflection signs stay out of the data files. A one-second control pulse test checks each axis.

**Stall.** `CL` is linear up to `α_stall`, then falls off over about 8° while `CD` rises sharply. Past the stall, the pitching moment drives angle of attack back toward that linear range: nose-down after a positive break, nose-up after a negative one, so inverted lift recovers instead of running away. A held stick cannot pin the wing deep past the stall; stick authority washes out with the overshoot, which is what lets a half-roll and a pull finish as a split-S. Upright, the break still happens at the stall angle and the nose drops if the pilot unloads. Arcade mode replaces the hard break with a smooth lift clamp, a gentler unload, and extra pitch damping.

**Ground effect.** Only induced drag and a small lift increment, and only in normal and realistic mode. The factor approaches 1 above about one wingspan and is clearly helpful in the last few feet. A test checks both ends.

**Propulsion.**

- Piston: static thrust at zero speed, fading toward cruise, scaled by density ratio to about the 0.7 power. `Power / V` is not used, because it blows up at standstill.
- Jet: thrust scaled by density, with a spool lag of about 1.5–2 s between the commanded detent and delivered thrust, in realistic mode.
- Detent `k`, from 0 through 10, commands `k / 10` of that engine's maximum. Detent 0 is zero thrust in every difficulty.

**Gravity and integration.** Gravity in NED is `(0, 0, +mg)`. The flat-earth body equations are:

```text
V̇ = F/m − ω × V + g_body
ω̇ = I⁻¹ (M − ω × Iω)
q̇ = ½ q ⊗ ω
ṗos = R(q) · V
```

Fixed step is 1/120 s. Normal and arcade use semi-implicit Euler. Realistic uses Heun (RK2) on the same derivative. Frame time is already clamped in `consumeSteps`. Angular velocity is updated, then velocity uses the new rates, then the quaternion and position use the new velocity. The quaternion is normalized every step.

**Quaternion check.** Identity attitude, pure positive pitch rate, held until the integral is 10°. The nose must rise. The same test for positive yaw must increase heading from north toward east. The norm stays 1. Phase 1 already checks a +90° rotation about Y and a unit norm after multiply.

**Gear.** Three wheels, positions in body axes. Each wheel is a vertical spring-damper against the terrain height. Pick stiffness so a parked airplane sits about 5–10 cm into the springs, and pick damping near critical so it does not pogo. Wheel forces are applied at the wheel, so rotation on takeoff and roll in a crosswind fall out of the same model. Brakes add longitudinal friction. Nosewheel steering follows the rudder at taxi speed. Weight-on-wheels is a spring force above a small threshold, and it drives the takeoff and landing logic.

Crash rules: wing contact with the ground, a descent rate past the gear limit, or load factor past the published envelope. Arcade widens those limits.

**Trim solver.** `trim.js` is both a test tool and the airborne spawn. For wings-level flight at a target speed it solves angle of attack and elevator so lift balances weight and pitching moment is zero, then picks the thrust detent nearest the thrust that holds that speed. If a new airplane cannot trim, its numbers are wrong and it does not ship.

## Fidelity modes

One integrator. The mode only changes which terms are added and how hard the limits are. Difficulty is chosen on the homepage and held for the whole flight. The pause menu can show it. It does not change in the air.

| | Arcade | Normal | Realistic |
|---|---|---|---|
| Stall | Soft clamp, extra pitch damping | Break and drag rise | Same, plus a clearer nose-down break |
| Coordination | Sideslip pulled back toward 0 | Pilot's job | Pilot's job, plus adverse yaw |
| Prop | Thrust along body x | Thrust along body x | Torque, P-factor, slipstream, gyroscopics |
| Ground | Forgiving gear, wide limits | Spring-damper gear | Same, plus crosswind weathervane |
| Engine | Detent responds immediately, weak density loss | Density-scaled thrust | Jet spool lag behind the detent |
| Envelope | Hard to overstress | Stall horn, overspeed warning | Overspeed and over-G end the flight |
| Landing grades | Wide | Moderate | Tight; a short or high runway can be a bad choice |

Arcade is still the same airplane. It is a gentler evaluation of the same forces, so handling differences between types remain.

## Airplanes

Data files, not subclasses. A new airplane is a new object that passes the same tests. Numbers below are calibration targets from commonly published performance, not a copied handbook. Inertias start as estimates and are adjusted until the response times feel right.

| | Trainer | Complex single | Light jet |
|---|---|---|---|
| Role | Docile, slow, obvious stall | Slippery, less forgiving | Energy management, lag |
| Gross mass | about 1110 kg | about 1450 kg | about 4600 kg |
| Stall, clean | about 53 KCAS | about 62 KCAS | about 95 KCAS |
| Stall, landing flaps | about 48 KCAS | about 55 KCAS | about 85 KCAS |
| Cruise | about 120 KTAS near 8,000 ft | about 165 KTAS | about 340 KTAS |
| Climb | about 700 ft/min | about 1,000 ft/min | about 3,000 ft/min |
| Gear | Fixed; G does nothing | Retractable | Retractable |
| Flaps | clean, takeoff, landing | clean, takeoff, landing | clean, takeoff, landing, plus speedbrake |
| Power | Piston, quick response | Piston, constant-speed treated as automatic in v1 | Jet with spool lag |

Each airplane defines three flap settings and no others:

```js
flaps: {
  clean:   { cl: 0, cd: 0, cm: 0 },
  takeoff: { cl, cd, cm },
  landing: { cl, cd, cm }
}
```

Clean is the default. Takeoff flaps add a modest lift increment and a little drag. Landing flaps add the large lift and drag increments used to hit the landing-configuration stall speed. Changing flaps changes the pitching moment, so the airplane needs a retrim.

Tuning order for each airplane:

1. `CLmax` from the stall-speed target: `Vs = sqrt(2W / (ρ S CLmax))`.
2. `CLα` from a lifting-line estimate, then confirm the trim angle of attack is a few degrees in cruise.
3. `CD0` and induced-drag factor so cruise thrust and lift-to-drag match the cruise target.
4. `Cmα` negative. Static margin is looser on the jet than on the trainer. A pitch pulse must return toward trim.
5. Pitch damping `Cmq` so the short-period motion dies in about a second on the trainer and does not oscillate forever.
6. Lateral derivatives until the roll and yaw signs are correct, adverse yaw is mild in normal mode, and the nose settles after a rudder kick.
7. Thrust until takeoff roll and climb rate are in the right neighborhood. Order of magnitude is the bar.

Phugoid check, independent of most coefficients: period is about `π √2 · V / g`. At 60 m/s that is roughly 27 seconds. If the long-period motion is wildly different, lift and drag versus speed are wrong.

## Homepage

The game opens on a homepage and stays there until Start. The WebGL view and the instrument panel are created underneath and hidden. Returning from a flight shows the same page with the last choices still filled in.

The player picks four things, then a mode-specific option:

| Choice | Options |
|---|---|
| Game mode | Free flight, Cross country |
| Difficulty | Arcade, Normal, Realistic |
| Airplane | Trainer, Complex single, Light jet |
| World | Built-in world, a recent generated world, or Generate new world |

Free flight then asks for the spawn airport and either **On the runway** or **Airborne, trimmed**. Cross country asks for a departure airport and a destination airport, which must be different. Start stays disabled until those are valid.

Generate new world builds a world immediately, selects it, and shows a briefing list: seed, airport names, elevations, runway headings, runway lengths, and the distance between airports. The same seed always rebuilds the same world. Recent seeds are kept in `localStorage`, about eight of them, so a world can be selected again. The built-in world is a fixed seed plus a hand-checked airport layout, stored in the same record shape.

A controls list is on the homepage and inside the pause menu.

```mermaid
flowchart TD
  home[Homepage] --> start[Start flight]
  start --> fly[Flying]
  fly --> pause[Pause menu]
  pause --> fly
  pause --> home
  fly --> report[Landing or crash report]
  report --> home
  report --> start
```

**Pause menu, key P.** The simulation and the audio clock stop, and frame time is not allowed to pile up underneath the menu. The menu shows the current mode, difficulty, airplane, and world, plus Resume, Restart, and Homepage. Restart uses the same choices. Homepage discards the flight and returns with those choices still selected. P resumes, and so does Resume. While this menu is up, the flight keys do nothing.

The end-of-flight card shows the landing report or the crash reason, then Retry and Homepage.

## Keyboard

Attitude keys are held. Throttle, flaps, gear, trim, camera, and pause are sticky.

Roll is A and D. F stays on flaps, because that key cycles clean, takeoff, and landing. The earlier draft that put roll on A and F is superseded by this table.

| Action | Key | Behavior |
|---|---|---|
| Roll left | A | Holds toward full left roll, springs back to center on release |
| Roll right | D | Holds toward full right roll, springs back on release |
| Pitch up | S | Pull the stick back. Nose up, springs back on release |
| Pitch down | W | Push the stick forward. Nose down, springs back on release |
| Rudder left | Q | Springs back on release |
| Rudder right | E | Springs back on release |
| Flaps | F | Clean, then takeoff, then landing, then clean again |
| Gear | G | Toggles down and up |
| Thrust up | Up arrow | One detent per tap, or by holding |
| Thrust down | Down arrow | One detent per tap, or by holding |
| Trim nose up | `[` | Sticky |
| Trim nose down | `]` | Sticky |
| Camera | C | Third person, then cockpit, then third person |
| Pause | P | Opens or closes the pause menu |

If both keys in a pair are held (A and D, W and S, Q and E, Up and Down), that axis does not move.

Surface commands move toward ±1 at about 2.5 units per second, so full deflection takes about 0.4 seconds, and spring back to center a little faster. The same rates apply in every difficulty. What changes between difficulties is the airplane's response. The browser's own key-repeat is ignored. The sim steps inputs from keydown and keyup on the simulation clock, and the arrow keys do not scroll the page.

The instrument panel shows thrust as **0–10**, flaps as **CLEAN**, **T/O**, or **LAND**, and gear as **DOWN** or **UP**. Airspeed stays a separate instrument. The arrows set thrust. They do not set speed. Speed is whatever the airplane does with that thrust, its attitude, and the air.

**Thrust lever.** Eleven detents, 0 through 10. Detent 10 is maximum thrust command. Detent 0 is zero thrust. A tap moves one detent. Holding moves one detent immediately, then one more every 0.12 seconds of sim time. Ten taps from the bottom reach maximum thrust.

A runway start, including every cross-country departure, begins at detent 0, flaps clean, brakes set, gear down. An airborne free-flight start is the exception: the trim solver picks the detent nearest the thrust that holds the spawn speed, and the homepage labels that option **Airborne, trimmed**. The lever still only moves in those same steps.

Jet spool lag still applies in realistic mode. The detent moves immediately, and delivered thrust catches up.

**Flaps.** Each press moves clean → takeoff → landing → clean.

**Gear.** G toggles the gear. Retractable airplanes spawn gear-down on the runway and gear-up when the start is airborne and trimmed. The trainer's gear is fixed, so G does nothing to it. Extended gear adds drag.

**Camera.** The flight starts in third person. C switches between that chase camera and the cockpit camera. There is no third camera on this key.

Gamepad, when it is added, drives these same actions: the left stick is roll and pitch, bumpers are rudder, and the triggers step the same 0–10 thrust lever.

## Worlds

A world is a seed, a terrain-parameter set, and airport records. The simulator only asks for height at a point and for those records.

Terrain height is a pure function: a few summed hills, then blended flat inside each airport's pad so every runway is level. Chunks are regenerated around the camera. Nothing is loaded from an image.

Each airport record: id, name, elevation, position, and one or more runways (heading, length, width, surface).

The built-in world is the hand-checked region used by takeoff, landing, and navigation tests. It has four airports: one long and near sea level, one short, one high, and runway headings spread far enough apart that one wind is a crosswind somewhere.

Generate new world uses a small seeded generator in the repo, with no noise library:

1. Seed a local random-number generator.
2. Build the height function from a handful of broad seeded hills, one inland peak, and one straight shore. The shore is the only water, so it does not tile.
3. Place four airports by rejection sampling, 15 to 55 nautical miles apart, inside a region of about 180 nautical miles. Fifty-five nautical miles is inside a 10 minute cruise in the light jet.
4. Give them roles the seed cannot skip: one runway at least 5,000 feet, one runway at most 3,000 feet, elevations that differ by at least 2,000 feet, and headings that are not all within 20° of each other.
5. Stamp a flat airport pad into the height function so every runway is level.
6. Name the world and the airports from syllable lists stored in the repo, and show the seed.

The briefing can warn when the chosen airplane's takeoff distance is a poor match for the chosen runway, especially the light jet on the short or high runway in realistic mode. The player can still start.

## Sessions and landing

**Free flight.** The homepage picks airplane, difficulty, world, airport, and runway start or airborne start. No score. Reset from the pause menu returns to the same spawn. The airborne spawn comes from the trim solver.

**Cross country.** Starts on the departure runway at thrust 0, flaps clean, brakes set, gear down.

```mermaid
stateDiagram-v2
  [*] --> Briefing
  Briefing --> Flying
  Flying --> Landed
  Flying --> Crashed
  Landed --> Briefing
  Crashed --> Briefing
```

Briefing shows departure, destination, runway heading, distance, estimated time at cruise, wind (direction the wind is from, and speed), and fuel. The panel shows bearing and distance to the destination. The approach gate is inside 5 nm, below the gate altitude, and within 30° of the landing runway. Touchdown is judged on the first main-gear contact.

Landing report:

- Centerline offset
- Heading error
- Descent rate
- Airspeed versus 1.3 times landing-configuration stall speed
- Nosewheel-first contact
- Runway remaining

Arcade turns that into a 0–100 score with wide bands. Normal shows the numbers and a clear pass or fail. Realistic fails the flight on a hard landing, a runway excursion, or a stall on short final. A go-around is always available: add power, climb, and the approach gate resets.

Fuel mass is part of the weight. Center of gravity stays fixed in v1. Arcade and normal can turn fuel burn off. Realistic cross-country uses a burn rate tied to power, with a reserve checked on the homepage briefing.

## What the player sees

The world can look like a cartoon and still read as a place to fly. Flat-shaded colors, a sky with a sun and a few clouds, fog with distance, a blob shadow, and runway paint in the shader. Between the airports the ground rises into hills and snowy mountains, trees stand off the pavement, and some of the coast is open water. Each airplane is still a handful of boxes: a canopy, colored wing tips, and a spinning prop disc on the pistons. No texture files. Lighting is one directional sun plus a hemisphere of ambient light.

Cameras: spring-damped chase, and cockpit at the pilot eye position, with nose geometry hidden or clipped. C cycles those two. A fixed tower view is not on this key.

The panel is one 2D canvas along the bottom: attitude indicator, airspeed, altimeter, vertical speed, heading, slip ball, thrust 0–10, flap name, gear, and a stall light. Attitude and the slip ball matter more than decorating the rest. The attitude indicator uses pitch and bank from the quaternion. Stall is also a tone.

## Remaining phases

Do these in order. Do not start a phase until the previous exit checks pass. Draw numbers on the screen before drawing the world, so a bad force is obvious. Use the built-in world for Phases 2 through 9. Debug keys are fine until Phase 7. The homepage replaces them in Phase 9.

### Phase 2 — A brick that falls

Completed. State, NED/body conversions, gravity-only dynamics, and the semi-implicit integrator are in place. The free-fall and attitude exit checks pass.

- State object and NED/body conversions.
- Gravity only. No aero.
- Semi-implicit integrator.

Exit: from rest, altitude loss matches `½ g t²` within a fraction of a percent after 2 seconds. A pitched brick keeps its attitude while it falls. A pitched brick with an angular rate matches the quaternion check in the world. Identity attitude with a pure positive pitch rate, held to 10°, raises the nose. Positive yaw increases heading from north toward east. The quaternion norm stays 1.

### Phase 3 — Longitudinal flight and trim

Completed. Atmosphere, longitudinal forces, piston thrust, and the trim solver are in place. The trainer holds a trimmed cruise, and the longitudinal exit checks pass.

- ISA module, with tests at sea level and at 5,000 ft (density ratio about 0.86).
- Lift, drag, and pitching moment. Elevator included. No roll or yaw yet.
- Crude piston thrust, commanded by the 0–10 detent once controls exist. Until Phase 7, a debug thrust value is enough.
- Trim solver.
- A text overlay: airspeed, altitude, vertical speed, angle of attack, pitch, elevator.

Exit: the trainer holds a trimmed cruise within about 5% of the target speed and does not slowly pitch off. Idle from cruise descends. A pitch pulse returns toward the trim attitude. Stall speed in a slow level deceleration is within about 3 knots of the target. Phugoid period is in the neighborhood of `π √2 · V / g`. Force direction at zero angle of attack matches `X = −D` and `Z = −L`.

### Phase 4 — All six degrees of freedom

Completed. Lateral forces, aileron, rudder, and the three flap settings are in place. The six-degree exit checks pass.

- Lateral coefficients, aileron, rudder.
- The three flap settings, with increments to lift, drag, and moment.
- Fidelity flags exist, but only normal is tuned.

Exit: a right roll command rolls right, a nose-up command raises the nose, and a right rudder command yaws right. Releasing controls from a sideslip returns toward wings-level. Landing flaps lower the stall speed and pitch the nose in the direction the moment coefficient says. The trim solver still finds a landing-configuration trim. A flap-cycle test checks order and the matching lift increment.

### Phase 5 — Takeoff and landing, still with numbers

Completed. Terrain, gear, brakes, steering, weight on wheels, and the landing report are in place. The ground exit checks pass.

- Terrain height function and one flat runway on the built-in world.
- Three gear springs, brakes, nosewheel steering.
- Weight-on-wheels, liftoff, and the landing report computed from telemetry.
- Crash when descent rate or wing strike exceeds the limit.

Exit: parked on the runway, the airplane settles and stays put, and total normal force matches weight. Full power, brakes released, rotation, liftoff, and the ground roll is in the right neighborhood for the trainer. A stabilized approach can be flown from the numbers alone, and the landing report fills in. A deliberate 2,000 ft/min arrival is a crash. Releasing brakes with idle power does not roll the airplane through the terrain.

### Phase 6 — See the airplane

Completed. The sky, terrain, runway, trainer mesh, chase camera, and render origin are in place. The airplane can be flown visually.

- Shader for a sky gradient from view direction and altitude.
- Terrain mesh from the height function, colored by height and slope. Fog in the fragment shader.
- Runway quad aligned with the runway heading, centerline in the shader.
- Trainer mesh from code-built panels. Chase camera damped behind the velocity vector, looking slightly ahead of the nose.
- Render origin rebasing.

Exit: the Phase 5 airplane can be flown visually, the airport can be left until it is a speck, and the airplane can come back without the mesh shaking. The horizon banks with the airplane. The runway points down its true heading.

### Phase 7 — This keyboard, and flight by feel

Completed. The key table, thrust detents, flap cycle, trim, cockpit camera, instrument panel, and stall horn are in place. S pulls the nose up and W pushes it down.

- Implement the key table, sim-time repeats, the 0–10 thrust lever, the three-step flap cycle, gear toggle, trim, and C between third person and cockpit.
- Instrument canvas listed above, driven only by sim state.
- Panel labels for thrust, flaps, and gear.
- Stall horn via Web Audio.
- Cockpit camera.
- P freezes the sim. The full pause menu can wait for Phase 9.

Exit: from a runway start at thrust 0 and clean flaps, ten taps of Up reach maximum thrust, holding Up walks the same eleven detents, and Down returns to 0. F cycles clean, takeoff, landing, and back to clean. S raises the nose and releases back to center. W lowers the nose. A and D roll and release. Q and E yaw and release. C switches views both ways. A person who was not watching the debug numbers can take off, fly a box pattern, and land the trainer using the panel. Pause freezes both sim time and sound. A thrust-detent test covers 0 to 10 and back.

### Phase 8 — Three airplanes and three difficulties

Completed. The complex single, the light jet, and the arcade and realistic switches are in place. The same takeoff rolls a different distance in each airplane.

- Complex single and light jet as data. Trim, stall, sign, and takeoff checks run against their own targets. Landing-flap stall speeds come from the landing setting.
- Arcade and realistic are switches in the force build: soft stall and coordination assist; then prop effects, jet spool, and tighter crash limits.
- Airborne starts go through the trim solver.

Exit: the same takeoff is obviously different in the three airplanes. Arcade is easier to land and pulls a sideslip out instead of letting it develop. Realistic jet thrust lags the detent. A prop-torque check shows roll from power at low speed on the ground in realistic mode only. The trainer ignores G.

### Phase 9 — Homepage, pause menu, both game modes

Completed. The homepage, pause menu, free flight, and cross-country on the built-in world are in place. Both modes start only from the homepage.

- Homepage and pause menu, wired to the built-in world. Generate is visible and disabled.
- Session object owns spawn, wind, fuel policy, and the state machine.
- Free flight: runway start and airborne start, reset, change airplane.
- Cross-country: two airports, briefing, bearing and distance, approach gate, landing report, go-around, and the report card.

Exit: a flight cannot begin with a missing choice or with the same airport twice. P opens the pause menu, Resume continues without a time jump, and Homepage returns with the selections kept. Retry on the report starts the same flight. A short cross-country can be completed, and the landing report matches the telemetry. Crashing shows the reason. Changing difficulty on the homepage does not leak state from the previous flight. Free flight has no win state and can be reset cleanly.

### Phase 10 — Generated worlds

Completed. Generate new world is on, and the built-in seed is still the automated-test world.

- Seeded terrain, four constrained airports, names, the seed on the homepage, and `localStorage` history.
- The built-in seed stays the automated-test world. Harbor Field and North Field are unchanged. The high built-in airport is still Phase 11.

Exit: the same seed produces the same airports and the same height samples. A generated world always contains the long runway, the short runway, the elevation split, and differing headings. The homepage can generate one, fly a cross-country on it, return, and fly that seed again.

### Phase 11 — Wind, sound, gamepad

Completed. This is the last numbered phase.

- Session wind entered on the briefing and shown on the panel. Wind affects the airborne airplane and the approach. Realistic mode also weathervanes on the ground.
- East Strip and Mesa Field are on the built-in world. Harbor Field and North Field stay the test runways.
- Retractable gear drag and the jet speedbrake on V.
- Gamepad mapping onto the same actions and the same thrust detents.
- Engine and wind synth tied to RPM, throttle, and airspeed.
- `PHYSICS.md` repeats the axis conventions, the pilot-intent control signs, and the tuning checklist.

Exit: with a crosswind set, a normal-mode landing needs a deliberate slip or crab. The high airport makes the realistic trainer's takeoff roll clearly longer. Gamepad and keyboard fly the same 0–10 thrust lever. Sound starts and stops with the session.

Still later: Dryden turbulence, another airplane, a mouse yoke, a navigation sketch, real airport coordinates, and a WebGPU renderer.

## How to know the physics are real

Automated, as each phase lands:

- ISA density at two altitudes
- Quaternion kinematics and norm
- Free-fall distance
- Force direction at zero alpha
- Sign of pitch, roll, and yaw controls
- Trimmed cruise speed and a recoverable pitch pulse
- Stall speed within 3 knots
- Parked gear force equals weight
- Phugoid period in the right band
- Flap cycle order and the matching lift increment
- Thrust detents from 0 to 10 and back
- A world seed that rebuilds identical airport positions

Played, once Phase 7 exists, and again after each airplane:

- Taxi a straight line, stop, turn with rudder
- Normal takeoff, and a takeoff with flaps
- Climb, level-off, and slow flight near the stall horn
- Stall and recovery
- Power-off glide toward a known field
- A landing worth accepting, and one worth going around from
- A botched landing that the crash logic actually catches
- A runway start at thrust 0, flaps selected by hand, a box pattern, and a landing on the panel

When a handling change is only visible in a graph and a pilot cannot feel it, leave it out.

## Follow-on: the view

Flying between the fields shows hills, one snowy mountain northeast of Harbor Field, trees on the gentle ground, and open water west of the airports. The runways stay on their flat pads. A coarse mesh reaches 14 km and the far plane is 22 km, so that ground stays in view. The sky is a gradient with a sun and a few clouds. The near mesh is finer, and the coarse one is depth-offset under it so the two do not flicker where they overlap. Trees are rebuilt with the terrain. They stay off the pavement and out of the water, and they can stand on the flat grass around a runway.

Each airplane keeps the box construction. A canopy, wing-tip color, and a fuselage stripe make the three types easier to tell apart. The pistons still use a spinning disc. No texture files and no new packages: it is still vanilla WebGL2.

Seeded worlds use broad hills, one inland peak, and a single shore past the fields. The water does not repeat.

## Follow-on: tighter worlds

Generated airports stay 15 to 55 nm apart. The light jet cruises near 340 knots, and 55 nm is under a 10 minute leg. The built-in world is unchanged: Harbor Field, North Field, East Strip, and Mesa Field.

Each generated world has one shoreline on the far side of the fields, not a repeating sea. The hills are long enough that the corner map does not turn them into speckle. The map samples that relief more finely and smooths it up to the canvas. Extra space in the square stays inland, so the shore is a strip instead of half the frame, and the airport names are drawn with a dark edge so they read on green or blue.

## Follow-on: map

A north-up map sits in the bottom right of the flight view, above the panel. It draws the terrain between the world's airports and marks each runway, so the fields stay visible while you fly. The airplane is a heading arrow. On a cross-country the destination runway is picked out in yellow.

## Follow-on: engine sound

The engine tone is still synthesized, with no audio files. A piston is an exhaust pulse at the four-cylinder firing rate, a sub-harmonic, a quiet upper harmonic, prop hiss, and an idle lope that fades as the throttle opens. The lowpass opens with throttle and RPM. A jet is a fan sine and its octave, plus band-passed noise whose center rises with throttle. Wind noise is unchanged. Both still go silent when the flight is paused or over.

## Follow-on: the look

A look pass landed on the WebGL2 view. One lower sun, material lighting, denser ground near the airplane, and generated surface detail for the terrain, water, trees, runways, fields, and the three airplanes. No texture files and no new packages.

## Follow-on: ground, cockpit, and shorter hops

The detailed terrain reaches several kilometers, and each mesh crossfades on camera distance while its vertices morph onto the next lattice, so the boundary is not a hard block. The far mesh fades into the horizon instead of ending in a cut. Cockpit view sits behind a windshield frame and a glare shield, with the nose and cowl in sight and the trainer wing across the top of the windshield; the chase camera is unchanged. Forest stands are denser, and near canopies are lumpy rather than boxes. House gables and the hangar barrel are closed, so the roofs no longer show open ends. Generated airports sit about 12 to 40 nm apart, still one shore and still inside a 10 minute jet leg. The built-in fields are a little closer too. Harbor Field itself is unmoved.

## Follow-on: steady flight

The chase camera moves with the airplane, then eases only the viewing offset, so a long frame cannot throw the airplane forward and then drag it back. Terrain, trees, and water rebuild one mesh a frame. A recenter leaves the old mesh in place and the shader shifts it, instead of rebuilding every lattice in the same frame. Cockpit view is on the centerline behind the windshield, and the nose is closed by a firewall. Trim steps are 0.005, so one click stays near level. S still pulls the nose up and W pushes it down.

## Follow-on: Redford, and a lighter picture

Redford is one city on the plain northeast of Harbor Field, beside the route toward North Field and clear of every runway. A generated world gets one city the same way, inland of its low field, still one shore, not a stamp across the map. The streets and buildings are a single mesh, built on a quiet frame and then shifted with the camera origin, so a flying frame still rebuilds at most one of the terrain, tree, or water meshes. The smallest noise octave came out of the sky and the ground. A steady airborne frame at 1280×720, on this machine's software renderer, measured about 4.5 ms with nothing rebuilt. S still pulls the nose up and W pushes it down.

## Follow-on: impact, and a cooler picture

A descent past the gear limit, or a wing striking the ground, holds the view for a short beat before the crash card. The beat is a synthesized thud and crack, a camera kick, a dust burst on the ground, and a flash. Overspeed and overstress still open the card at once. The flight model is unchanged, including which arrivals count as a crash.

The picture control defaults to Balanced. Sharp keeps the old cap of 2 device pixels. Balanced caps a Retina buffer at 1.35, which is under half the pixels, and Cool is one pixel per CSS pixel at about 30 frames a second. The paused menu keeps the last frame. Heat on a fanless laptop is still mostly that full-screen shader running every refresh; fewer pixels is the lever that actually changes it. S still pulls the nose up and W pushes it down.

## Follow-on: a light fighter

The fighter uses the same force build as the other airplanes. It is heavier, faster, and shorter-coupled: about 145 knots clean, 128 knots with landing flaps, and a 420 knot cruise that trims on military power. Detents 0 through 8 are that dry rating. Detents 9 and 10 are afterburner, and full afterburner exceeds weight at sea level. Wave drag comes in past Mach 0.82 so a level dash does not run away through the envelope. Realistic mode still breaks on a firm stall, spools the engine, and can end the flight on 9 G or on overspeed. The cockpit stays on the centerline behind a closed nose. S still pulls the nose up and W pushes it down.

Pitch and roll damping on the fighter were light for its speed, so a held pull ran the nose through the stall and the break mushed it out, and a full-stick roll departed before a split-S could finish. Stiffer fighter damping lets a loop and a split-S complete from a normal entry. Flown too slow, it still stalls.

## Follow-on: a held stick settles

Full aft used to trim near 90° of angle of attack. The wing sat stalled, the nose broke, and the dive zoomed into the next stall. Elevator authority was brought back so full aft trims near the stall, and a cruise stick is speed-scheduled.

## Follow-on: stall is a mush, not a slam

The stall capture was slamming the nose the instant the wing reached CLmax, so a hard pull, a steep turn, or a loop felt like a stall and then a jolt. Lift now stays near the peak for several degrees past the stall, and the restoring moment is gentle. A deep stall still unloads. Full stick on the scheduled airplanes is a few-G pull that keeps pitching through a loop or a steep turn; it does not freeze the nose or snap into a stall. The stall horn waits a couple of degrees so a maneuver can use the wing. Trim steps stay 0.005. S pulls the nose up and W pushes it down.

## How to run what exists

```bash
npm test
npm start
```

Then open `http://127.0.0.1:8080`. Node is available through nvm; the checked version was 24.13.1. Commit finished phases with a message that says what the phase made true. Push `main` when a phase is complete.
