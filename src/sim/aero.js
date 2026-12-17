import { atmosphere, machNumber } from './atmosphere.js';
import { bodyToNed, nedToBody, altitudeOf, bankOf, pitchOf } from './frames.js';
import { engineThrust, thrustFraction } from './propulsion.js';
import { fidelityOf } from './fidelity.js';
import { flapSetting } from './flaps.js';

const STALL_FADE = 12 * Math.PI / 180;
// Lift stays near the peak across this fraction of STALL_FADE, then
// falls. A hard pull mushes instead of dumping the wing.
const STALL_MUSH = 0.35;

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
  return flapSetting(aircraft, flaps);
}

// Full stick at cruise is a firm pull. The same stick near the stall can
// still drive the wing through the critical angle. Effectiveness grows as
// speed falls, with full authority by pitchSchedule.
export function scheduledStick(aircraft, elevator, speed) {
  const vRef = aircraft.pitchSchedule;
  if (!vRef || !(speed > 1)) return elevator;
  const scale = Math.min(1, (vRef * vRef) / (speed * speed));
  return elevator * scale;
}

export function liftCoefficient(aircraft, alpha, elevator, qHat, flaps = 'clean', fidelity = null) {
  const deltas = flapDeltas(aircraft, flaps);
  const linear = aircraft.cl0
    + aircraft.clAlpha * alpha
    + aircraft.clElevator * elevator
    + deltas.cl
    + aircraft.clQ * qHat;

  const stall = aircraft.alphaStall;
  if (fidelity?.stall === 'soft') {
    const cap = aircraft.clMax + deltas.cl + aircraft.clElevator * elevator;
    if (linear > cap) return cap + 0.06 * Math.tanh((linear - cap) / 0.06);
    if (linear < -cap) return -cap + 0.06 * Math.tanh((linear + cap) / 0.06);
    return linear;
  }
  if (alpha <= stall && alpha >= -stall) return linear;

  const sign = alpha >= 0 ? 1 : -1;
  const depth = (Math.abs(alpha) - stall) / STALL_FADE;
  const drop = Math.max(0, Math.min(1, (depth - STALL_MUSH) / (1 - STALL_MUSH)));
  const peak = aircraft.cl0
    + aircraft.clAlpha * sign * stall
    + aircraft.clElevator * elevator
    + deltas.cl;
  const fallen = peak * (1 - 0.4 * drop);
  return fallen + aircraft.clQ * qHat;
}

export function groundEffectFactors(height, span) {
  const ratio = Math.max(0, height) / span;
  const proximity = Math.exp(-3.2 * ratio);
  return {
    lift: 1 + 0.12 * proximity,
    induced: 1 - 0.45 * proximity,
    proximity,
  };
}

function wingHeight(state, aircraft, world) {
  if (!world?.height) return null;
  const wingZ = aircraft.wingTipZ ?? -0.65;
  const offset = bodyToNed(state.attitude, { x: 0, y: 0, z: wingZ });
  const altitude = -(state.position.z + offset.z);
  const terrain = world.height(state.position.x + offset.x, state.position.y + offset.y);
  return altitude - terrain;
}

export function waveDragIncrement(aircraft, mach) {
  const peak = aircraft?.waveDrag;
  const crit = aircraft?.machCrit;
  if (!peak || !crit || !(mach > crit)) return 0;
  const x = Math.min(1.25, (mach - crit) / (aircraft.machBand ?? 0.14));
  return peak * x * x;
}

export function dragCoefficient(
  aircraft,
  cl,
  alpha,
  flaps = 'clean',
  gearDown = true,
  inducedFactor = 1,
  speedbrake = false,
  mach = 0,
) {
  const deltas = flapDeltas(aircraft, flaps);
  const gear = gearDown ? (aircraft.cdGear ?? 0) : 0;
  const boards = speedbrake && aircraft.speedbrake ? aircraft.speedbrake : 0;
  let cd = aircraft.cd0 + aircraft.inducedDrag * cl * cl * inducedFactor + deltas.cd + gear + boards;
  cd += waveDragIncrement(aircraft, mach);
  const over = Math.abs(alpha) - aircraft.alphaStall;
  if (over > 0) {
    const rise = Math.min(1.5, over / STALL_FADE);
    cd += 0.08 * rise + 0.12 * rise * rise;
  }
  return cd;
}

export function pitchingCoefficient(aircraft, alpha, elevator, qHat, flaps = 'clean', fidelity = null) {
  const deltas = flapDeltas(aircraft, flaps);
  let cm = aircraft.cm0
    + aircraft.cmAlpha * alpha
    + aircraft.cmElevator * elevator
    + deltas.cm
    + aircraft.cmQ * qHat
    // Negligible in the phugoid, and it opposes only a fast pitch rate.
    + (aircraft.cmQQ ?? 0) * qHat * Math.abs(qHat);
  if (fidelity?.extraPitchDamping) cm += aircraft.cmQ * 0.8 * qHat;
  // The spring starts at the stall, not before it. Starting early made
  // a hard pull feel stalled while the wing was still flying. Past the
  // stall it rises slowly, so the nose mushes instead of slamming.
  const past = Math.abs(alpha) - aircraft.alphaStall;
  if (past > 0) {
    const sign = alpha >= 0 ? 1 : -1;
    const firm = fidelity?.stall === 'firm' ? 1.35 : fidelity?.stall === 'soft' ? 0.4 : 1;
    const depth = past / STALL_FADE;
    // Gentle next to the stall so a pull mushes; cubic so a deep stall
    // still unloads instead of hanging.
    cm -= sign * firm * (0.28 * past + 1.6 * past * past + 22 * past * past * past);
    cm += aircraft.cmQ * (0.55 + 1.1 * Math.min(1, depth)) * qHat;
    if (fidelity?.stall !== 'soft') {
      const rise = Math.min(1, Math.max(0, depth - STALL_MUSH));
      cm += aircraft.cmStall * rise * firm * sign;
    }
    const wash = Math.abs(aircraft.cmElevator) * Math.min(1, Math.max(0, depth - STALL_MUSH)) * firm;
    cm -= sign * wash;
  }
  return cm;
}

const STICK_MANEUVER = 0.55;
const ALPHA_MUSH = 1.2 * Math.PI / 180;
const GRAVITY_SI = 9.80665;

// Full stick on a scheduled airplane is a load-factor pull, not a trim
// angle. Alpha is held just into the stall mush so a loop or a steep
// turn can use the wing. Pitch rate is fed forward from that load so
// the nose keeps coming around instead of freezing. Below about 1.05
// Vs the ordinary stall moment takes over. Brief presses stay on the
// aero elevator.
function maneuverPitchMoment(aircraft, state, flow, pitchStick, qbar, aeroMomentY) {
  const stick = Number.isFinite(pitchStick) ? pitchStick : null;
  if (!aircraft.pitchSchedule || stick == null || Math.abs(stick) <= STICK_MANEUVER) {
    return aeroMomentY;
  }
  const authority = Math.min(1, (Math.abs(stick) - STICK_MANEUVER) / (1 - STICK_MANEUVER));
  const stallSpeed = Math.max(aircraft.stallSpeed, 1);
  const flying = Math.min(1, Math.max(0, (flow.speed / stallSpeed - 1.05) / 0.25));
  const alphaCap = aircraft.alphaStall + ALPHA_MUSH;
  const past = Math.abs(flow.alpha) - aircraft.alphaStall;
  const attached = past <= 6 * Math.PI / 180
    ? 1
    : past >= 12 * Math.PI / 180
      ? 0
      : 1 - (past - 6 * Math.PI / 180) / (6 * Math.PI / 180);
  const blend = authority * flying * attached;
  if (blend <= 0) return aeroMomentY;

  const nExtra = aircraft.pitchG ?? 1.6;
  let nCmd = 1 + Math.sign(stick) * nExtra * authority;
  const nCeil = (aircraft.pitchCeil ?? 0.55) * (flow.speed / stallSpeed) * (flow.speed / stallSpeed);
  nCmd = Math.max(-nCeil, Math.min(nCeil, nCmd));
  // Only a nose-up zoom eases. A dive with the stick back still pulls,
  // which is what a split-S and a dive recovery need.
  const pitch = pitchOf(state.attitude);
  const steep = stick > 0
    ? Math.min(1, Math.max(0, (pitch - 48 * Math.PI / 180) / (28 * Math.PI / 180)))
    : 0;
  nCmd *= (1 - 0.7 * steep);
  const clCmd = nCmd * aircraft.mass * GRAVITY_SI / Math.max(qbar * aircraft.wingArea, 1);
  const alphaCmd = Math.max(-alphaCap, Math.min(alphaCap, (clCmd - aircraft.cl0) / aircraft.clAlpha));
  const nAvail = (aircraft.cl0 + aircraft.clAlpha * alphaCmd)
    * qbar * aircraft.wingArea
    / Math.max(aircraft.mass * GRAVITY_SI, 1);
  const onWing = Math.abs(flow.alpha) <= alphaCap + 2 * Math.PI / 180;
  const qFf = onWing
    ? Math.sign(stick) * Math.max(0.25, Math.abs(nAvail)) * GRAVITY_SI / Math.max(flow.speed, 28)
    : 0;
  const alphaErr = Math.max(-0.14, Math.min(0.14, alphaCmd - flow.alpha));
  const qDot = 14 * alphaErr + 6 * (qFf - state.omega.y);
  const commanded = aircraft.inertia.y * qDot;
  return aeroMomentY * (1 - blend) + commanded * blend;
}

// Below stall speed the dynamic pressure cannot drop a hanging nose, so
// a zoom that runs out of energy would sit in a tailslide and snap. This
// weathervanes angle of attack back toward the flight path only while
// crawling, which is the mushy break instead of a jolt.
function slowAlphaAlign(aircraft, state, flow, momentY) {
  if (flow.speed < 3) return momentY;
  if (Math.abs(flow.alpha) <= aircraft.alphaStall) return momentY;
  const limit = Math.max(aircraft.stallSpeed, 1) * 1.25;
  if (!(flow.speed < limit)) return momentY;
  const fade = 1 - flow.speed / limit;
  const alpha = Math.max(-0.55, Math.min(0.55, flow.alpha));
  return momentY + aircraft.inertia.y * fade * (-6.5 * alpha - 3.2 * state.omega.y);
}

function slowSteepBreak(aircraft, state, flow, momentY) {
  const pitch = pitchOf(state.attitude);
  const vs = Math.max(aircraft.stallSpeed, 1);
  if (flow.speed >= vs * 0.9 || pitch < 40 * Math.PI / 180) return momentY;
  const fade = Math.min(1, (vs * 0.9 - flow.speed) / (0.3 * vs));
  const steep = Math.min(1, (pitch - 40 * Math.PI / 180) / (30 * Math.PI / 180));
  return momentY - aircraft.inertia.y * fade * steep * (1.2 * Math.sign(pitch) + 2.4 * state.omega.y);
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

export function lateralCoefficients(aircraft, beta, aileron, rudder, pHat, rHat, fidelity) {
  const adverse = fidelity.adverseYaw ? aircraft.cnAileron : 0;
  const cy = aircraft.cyBeta * beta + aircraft.cyRudder * rudder;
  const cl = aircraft.clBeta * beta
    + aircraft.clAileron * aileron
    + aircraft.clRudder * rudder
    + aircraft.clP * pHat
    + aircraft.clR * rHat;
  let cn = aircraft.cnBeta * beta
    + adverse * aileron
    + aircraft.cnRudder * rudder
    + aircraft.cnP * pHat
    + aircraft.cnR * rHat;
  let side = cy;
  if (fidelity.coordinationAssist) {
    side += -0.4 * beta;
    cn += 0.16 * beta - 0.25 * rHat;
  }
  return { cy: side, cl, cn };
}

export function longitudinalForces(state, aircraft, inputs = {}, world = null) {
  const altitude = altitudeOf(state.position);
  const air = atmosphere(altitude);
  const flow = airflow(state, world);
  const rawElevator = inputs.elevator ?? state.controls?.elevator ?? 0;
  // A split-S pulls from inverted and has to keep full authority or the
  // nose never comes through. A mere bank, including the yaw a propeller
  // adds in a climb, still uses the cruise schedule.
  const inverted = Math.abs(bankOf(state.attitude)) > 0.5 * Math.PI;
  const elevator = inverted
    ? rawElevator
    : scheduledStick(aircraft, rawElevator, flow.speed);
  const aileron = inputs.aileron ?? state.controls?.aileron ?? 0;
  const rudder = inputs.rudder ?? state.controls?.rudder ?? 0;
  const flaps = inputs.flaps ?? state.controls?.flaps ?? 'clean';
  const gearDown = inputs.gearDown ?? state.controls?.gearDown ?? true;
  const speedbrake = inputs.speedbrake ?? state.controls?.speedbrake ?? false;
  const fidelity = fidelityOf(inputs, state);
  const speed = flow.speed;
  const qHat = speed > 1 ? state.omega.y * aircraft.meanChord / (2 * speed) : 0;
  const pHat = speed > 1 ? state.omega.x * aircraft.wingSpan / (2 * speed) : 0;
  const rHat = speed > 1 ? state.omega.z * aircraft.wingSpan / (2 * speed) : 0;
  const height = wingHeight(state, aircraft, world);
  const effect = height == null || !fidelity.groundEffect
    ? { lift: 1, induced: 1, proximity: 0 }
    : groundEffectFactors(height, aircraft.wingSpan);
  const cl = liftCoefficient(aircraft, flow.alpha, elevator, qHat, flaps, fidelity) * effect.lift;
  const mach = machNumber(speed, air.temperature);
  const cd = dragCoefficient(aircraft, cl, flow.alpha, flaps, gearDown, effect.induced, speedbrake, mach);
  const cm = pitchingCoefficient(aircraft, flow.alpha, elevator, qHat, flaps, fidelity);
  const lateral = lateralCoefficients(aircraft, flow.beta, aileron, rudder, pHat, rHat, fidelity);
  const qbar = 0.5 * air.density * speed * speed;
  const lift = qbar * aircraft.wingArea * cl;
  const drag = qbar * aircraft.wingArea * cd;
  const side = qbar * aircraft.wingArea * lateral.cy;
  const aero = bodyForceFromLiftDrag(lift, drag, flow.alpha);
  aero.y = side;
  const command = thrustFraction(inputs, state);
  const delivered = fidelity.spool && aircraft.engine === 'jet'
    ? (state.engineSpool ?? 0)
    : command;
  const thrust = engineThrust(aircraft, delivered, speed, air.density, fidelity);
  const force = {
    x: aero.x + thrust,
    y: aero.y,
    z: aero.z,
  };
  const moment = {
    x: qbar * aircraft.wingArea * aircraft.wingSpan * lateral.cl,
    y: qbar * aircraft.wingArea * aircraft.meanChord * cm,
    z: qbar * aircraft.wingArea * aircraft.wingSpan * lateral.cn,
  };
  if (fidelity.propEffects && aircraft.engine !== 'jet') {
    moment.x -= (aircraft.propTorque ?? 0) * thrust;
    moment.z -= (aircraft.pFactor ?? 0) * thrust * Math.max(0, flow.alpha);
    moment.z -= (aircraft.slipstream ?? 0) * thrust / (1 + speed / 40);
    const gyro = aircraft.propInertia ?? 0;
    moment.y += gyro * state.omega.z;
    moment.z -= gyro * state.omega.y;
  }
  moment.y = maneuverPitchMoment(aircraft, state, flow, inputs.pitchStick, qbar, moment.y);
  moment.y = slowAlphaAlign(aircraft, state, flow, moment.y);
  moment.y = slowSteepBreak(aircraft, state, flow, moment.y);
  return {
    force,
    moment,
    aero,
    thrust,
    lift,
    drag,
    side,
    cl,
    cd,
    cm,
    cy: lateral.cy,
    clRoll: lateral.cl,
    cn: lateral.cn,
    alpha: flow.alpha,
    beta: flow.beta,
    airspeed: speed,
    density: air.density,
    altitude,
    qbar,
    flaps,
    fidelity: fidelity.id,
    groundEffect: effect,
    wingHeight: height,
  };
}
