# Flight model notes

This is the short version of the conventions, so the next airplane does not restart the argument. The long version is `docs/flight-sim.plan.md`.

## Axes

World frame is north-east-down. X is north, Y is east, Z is down. Altitude is the negation of Z.

Body frame is X forward, Y right, Z down. The attitude quaternion rotates a body vector into NED. It is a Hamilton quaternion, scalar first. Angular velocity is in body axes: roll p about X, pitch q about Y, yaw r about Z.

Positive pitch rate raises the nose. Positive yaw rate increases heading from north toward east. Positive bank drops the right wing.

Internal units are SI. The panel shows knots, feet, feet per minute, and degrees.

## Pilot intent

Control numbers stored on the airplane are pilot intent, not textbook surface deflections.

- Positive pitch command is stick back. S, and pulling the left stick, raise the nose. W, and pushing the stick, lower it.
- Positive roll command is stick right. D rolls right.
- Positive rudder yaws the nose right. E, and the right bumper, yaw right.
- Thrust is detents 0 through 10. Detent 0 is zero thrust in every difficulty. The arrow keys and the triggers step the same lever.
- Flaps cycle clean, takeoff, landing, then clean. V toggles the jet speedbrake. The trainer has no speedbrake, and its gear is fixed.

Roll and yaw move toward the stick at about 2.5 per second. Pitch moves at about 1 per second, so a brief press is a small elevator change instead of a full-aft stall. All three spring back faster. The rates are the same in every difficulty. Past the stall the wing mushes: lift stays near the peak for several degrees, and the restoring moment is gentle, so a hard pull or a steep turn does not slam the nose the other way. A deep stall still unloads. Full stick at cruise is a few-G pull that can finish a loop or a steep turn; the nose does not freeze or jolt back through the stall.

## Wind

The homepage wind is the direction it comes from, and a speed in knots. The flight model uses the air-mass velocity in NED: a wind from the north moves the air south. Airflow is ground velocity minus that wind, in body axes.

Holding the runway heading in a crosswind leaves a sideslip and a drifting ground track. Crabbing the nose into the wind takes the sideslip out. Realistic mode also yaws the nose into the wind while the wheels are on the ground. Arcade and normal do not add that extra ground moment. Turbulence is not modeled.

## Tuning a new airplane

One data object, the same tests. If it cannot trim, the numbers are wrong and it does not ship.

1. `CLmax` from the stall-speed target: `Vs = sqrt(2W / (ρ S CLmax))`.
2. `CLα` from a lifting-line estimate. Cruise angle of attack should be a few degrees.
3. `CD0` and the induced-drag factor so cruise thrust and lift-to-drag match the cruise target. Retractable gear adds `cdGear` only while it is down. The jet speedbrake adds its own drag increment on top.
4. `Cmα` negative. The jet's static margin is looser than the trainer's. A pitch pulse must return toward trim. Past the stall, the moment unloads angle of attack from either side, and a held stick cannot pin a deep stall. That is what lets a half-roll and a pull finish. Full elevator trims near the stall, not through it.
5. `Cmq` so the trainer's short-period motion dies in about a second. `Cmqq` opposes a fast pitch rate without changing that slow motion. `pitchSchedule` is the speed below which the elevator is at full strength; faster than that, the stick softens so a cruise pull is a turn, not a snap stall.
6. Lateral derivatives until roll and yaw signs are right, adverse yaw is mild in normal mode, and the nose settles after a rudder kick.
7. Thrust until takeoff roll and climb are in the right neighborhood. Order of magnitude is the bar.

Phugoid period is about `π √2 · V / g`. At 60 m/s that is roughly 27 seconds.

Difficulty does not change the airplane. It chooses which terms are added and how hard the limits are. Normal is the tuned default. Arcade softens the stall and pulls sideslip out. Realistic adds prop effects, jet spool, the ground weathervane, and tighter crash limits.

## Gamepad

Standard mapping, same actions as the keys.

| Control | Action |
|---|---|
| Left stick | Roll and pitch. Back is nose up. |
| Bumpers | Rudder. Left bumper yaws left. |
| Triggers | Thrust detents. Right trigger up, left trigger down. |
| A | Flaps |
| B | Brakes |
| X | Gear |
| Y | Speedbrake, jet only |
| D-pad up / down | Trim nose up / nose down |
| Right stick click | Camera |
| Start | Pause |
