import { atmosphere } from './atmosphere.js';
import { nedToBody, altitudeOf } from './frames.js';
import { pistonThrust, thrustFraction } from './propulsion.js';

const STALL_FADE = 8 * Math.PI / 180;

export function airflow(state, world = null) {
  const windNed = world?.wind ?? { x: 0, y: 0, z: 0 };
  const windBody = nedToBody(state.attitude, windNed);
  const u = state.velocity.x - windBody.x;
  const v = state.velocity.y - windBody.y;
  const w = state.velocity.z - windBody.z;
  const speed = Math.hypot(u, v, w);
  const alpha = Math.atan2(w, u);
  const beta = Math.atan2(v, Math.hypot(u, w));
  return { u, v, w, speed, alpha, beta };
}

function flapDeltas(aircraft, flaps) {
  const setting = aircraft.flaps?.[flaps] ?? aircraft.flaps?.clean ?? { cl: 0, cd: 0, cm: 0 };
  return setting;
}

export function liftCoefficient(aircraft, alpha, elevator, qHat, flaps = 'clean') {
  const deltas = flapDeltas(aircraft, flaps);
  const linear = aircraft.cl0
    + aircraft.clAlpha * alpha
    + aircraft.clElevator * elevator
    + deltas.cl
    + aircraft.clQ * qHat;

  const stall = aircraft.alphaStall;
  if (alpha <= stall && alpha >= -stall) return linear;

  const sign = alpha >= 0 ? 1 : -1;
  const over = Math.min(1, (Math.abs(alpha) - stall) / STALL_FADE);
  const peak = aircraft.cl0
    + aircraft.clAlpha * sign * stall
    + aircraft.clElevator * elevator
    + deltas.cl;
  const fallen = peak * (1 - 0.55 * over);
  return fallen + aircraft.clQ * qHat;
}

export function dragCoefficient(aircraft, cl, alpha, flaps = 'clean', gearDown = true) {
  const deltas = flapDeltas(aircraft, flaps);
  const gear = gearDown ? (aircraft.cdGear ?? 0) : 0;
  let cd = aircraft.cd0 + aircraft.inducedDrag * cl * cl + deltas.cd + gear;
  const over = Math.abs(alpha) - aircraft.alphaStall;
  if (over > 0) {
    const rise = Math.min(1.5, over / STALL_FADE);
    cd += 0.08 * rise + 0.12 * rise * rise;
  }
  return cd;
}

export function pitchingCoefficient(aircraft, alpha, elevator, qHat, flaps = 'clean') {
  const deltas = flapDeltas(aircraft, flaps);
  let cm = aircraft.cm0
    + aircraft.cmAlpha * alpha
    + aircraft.cmElevator * elevator
    + deltas.cm
    + aircraft.cmQ * qHat;
  const over = Math.abs(alpha) - aircraft.alphaStall;
  if (over > 0) {
    const rise = Math.min(1, over / STALL_FADE);
    cm += aircraft.cmStall * rise;
  }
  return cm;
}

// Wind-axis lift and drag, rotated into body axes.
// At alpha = 0 this is X = -D and Z = -L.
export function bodyForceFromLiftDrag(lift, drag, alpha) {
  const sinA = Math.sin(alpha);
  const cosA = Math.cos(alpha);
  return {
    x: lift * sinA - drag * cosA,
    y: 0,
    z: -lift * cosA - drag * sinA,
  };
}

export function longitudinalForces(state, aircraft, inputs = {}, world = null) {
  const altitude = altitudeOf(state.position);
  const air = atmosphere(altitude);
  const flow = airflow(state, world);
  const elevator = inputs.elevator ?? state.controls?.elevator ?? 0;
  const flaps = inputs.flaps ?? state.controls?.flaps ?? 'clean';
  const gearDown = inputs.gearDown ?? state.controls?.gearDown ?? true;
  const speed = flow.speed;
  const qHat = speed > 1 ? state.omega.y * aircraft.meanChord / (2 * speed) : 0;
  const cl = liftCoefficient(aircraft, flow.alpha, elevator, qHat, flaps);
  const cd = dragCoefficient(aircraft, cl, flow.alpha, flaps, gearDown);
  const cm = pitchingCoefficient(aircraft, flow.alpha, elevator, qHat, flaps);
  const qbar = 0.5 * air.density * speed * speed;
  const lift = qbar * aircraft.wingArea * cl;
  const drag = qbar * aircraft.wingArea * cd;
  const aero = bodyForceFromLiftDrag(lift, drag, flow.alpha);
  const thrust = pistonThrust(
    aircraft,
    thrustFraction(inputs, state),
    speed,
    air.density,
  );
  const force = {
    x: aero.x + thrust,
    y: aero.y,
    z: aero.z,
  };
  const moment = {
    x: 0,
    y: qbar * aircraft.wingArea * aircraft.meanChord * cm,
    z: 0,
  };
  return {
    force,
    moment,
    aero,
    thrust,
    lift,
    drag,
    cl,
    cd,
    cm,
    alpha: flow.alpha,
    beta: flow.beta,
    airspeed: speed,
    density: air.density,
    altitude,
    qbar,
  };
}
