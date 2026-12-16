import { atmosphere, machNumber } from './atmosphere.js';
import { bodyToNed, nedToBody, altitudeOf } from './frames.js';
import { engineThrust, thrustFraction } from './propulsion.js';
import { fidelityOf } from './fidelity.js';
import { flapSetting } from './flaps.js';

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
  return flapSetting(aircraft, flaps);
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
  const over = Math.min(1, (Math.abs(alpha) - stall) / STALL_FADE);
  const peak = aircraft.cl0
    + aircraft.clAlpha * sign * stall
    + aircraft.clElevator * elevator
    + deltas.cl;
  const fallen = peak * (1 - 0.55 * over);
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
    // Linear Cmq that would stop a cruise pull from running through the
    // stall also stretches the phugoid. This term is negligible at that
    // slow rate and opposes the nose only once it is moving quickly.
    + (aircraft.cmQQ ?? 0) * qHat * Math.abs(qHat);
  if (fidelity?.extraPitchDamping) cm += aircraft.cmQ * 0.8 * qHat;
  const over = Math.abs(alpha) - aircraft.alphaStall;
  if (over > 0) {
    const sign = alpha >= 0 ? 1 : -1;
    const depth = over / STALL_FADE;
    // Arcade keeps a soft lift clamp and a gentler unload. Normal and
    // realistic get the nose-down (or nose-up) break on top of that.
    const firm = fidelity?.stall === 'firm' ? 1.8 : fidelity?.stall === 'soft' ? 0.65 : 1;
    if (fidelity?.stall !== 'soft') {
      const rise = Math.min(1, depth);
      // cmStall is negative. On a positive stall that is nose-down, which
      // unloads the wing. The same moment on a negative stall has to pitch
      // the nose the other way, or inverted alpha runs away from the wing.
      cm += aircraft.cmStall * rise * firm * sign;
    }
    // Full stick otherwise trims far past the stall: elevator moment is
    // much larger than cmAlpha plus the small saturated break, so a held
    // pull sits near 50° with the lift already collapsed. Wash the stick
    // out with depth so the nose returns toward the stall angle and the
    // flight path can follow.
    const wash = Math.abs(aircraft.cmElevator) * Math.min(2.5, depth) * firm;
    cm -= sign * wash;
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
  const elevator = inputs.elevator ?? state.controls?.elevator ?? 0;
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
