import { altitudeOf, bankOf, bodyToNed, headingOf, pitchOf } from '../sim/frames.js';
import { panelWind } from '../sim/wind.js';

const KNOT = 0.514444;
const FEET = 3.28084;
const FPM = 196.850394;

export function flapLabel(flaps) {
  if (flaps === 'takeoff') return 'T/O';
  if (flaps === 'landing') return 'LAND';
  return 'CLEAN';
}

export function gearLabel(gearDown) {
  return gearDown ? 'DOWN' : 'UP';
}

// Below this airspeed the flow angle is not a useful stall signal.
const STALL_HORN_SPEED = 12;

// The horn waits a couple of degrees past CLmax so a hard pull or a
// steep turn can use the wing. A 1G stall still lights it once the
// nose has mushed through.
const STALL_HORN_MARGIN = 2.5 * Math.PI / 180;

export function isStalled(alpha, alphaStall, airspeed) {
  return airspeed >= STALL_HORN_SPEED && alpha >= alphaStall + STALL_HORN_MARGIN;
}

// Nose up moves the horizon down. The offset is in the same units as halfHeight.
export function horizonOffset(pitch, halfHeight) {
  const fraction = pitch / (25 * Math.PI / 180);
  return Math.max(-halfHeight, Math.min(halfHeight, fraction * halfHeight));
}

// Positive sideslip moves the ball to the right.
export function slipOffset(beta, halfWidth) {
  const fraction = Math.max(-1, Math.min(1, beta / (12 * Math.PI / 180)));
  return fraction * halfWidth;
}

export function panelReading(state, controls, forces, aircraft, nav = null, wind = null) {
  const vertical = -bodyToNed(state.attitude, state.velocity).z;
  let heading = headingOf(state.attitude) * 180 / Math.PI;
  heading = ((heading % 360) + 360) % 360;
  return {
    pitch: pitchOf(state.attitude),
    bank: bankOf(state.attitude),
    heading,
    airspeedKt: forces.airspeed / KNOT,
    altitudeFt: altitudeOf(state.position) * FEET,
    verticalFpm: vertical * FPM,
    sideslip: forces.beta,
    detent: controls.detent,
    flaps: controls.flaps,
    flapText: flapLabel(controls.flaps),
    gearDown: controls.gearDown,
    gearText: gearLabel(controls.gearDown),
    brakes: controls.brakes,
    elevatorTrim: controls.elevatorTrim,
    stalled: isStalled(forces.alpha, aircraft.alphaStall, forces.airspeed),
    paused: Boolean(controls.paused),
    crashed: Boolean(state.crashed),
    crashReason: state.crashReason || '',
    camera: controls.camera,
    aircraftName: aircraft.name,
    fidelity: forces.fidelity,
    destination: nav?.destination ?? '',
    bearingDeg: nav?.bearing ?? null,
    distanceNm: nav?.distanceNm ?? null,
    windText: panelWind(wind),
    speedbrakeText: aircraft.speedbrake ? (controls.speedbrake ? 'OUT' : 'IN') : '',
  };
}

export function drawPanel(ctx, reading, width, height) {
  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = 'rgba(10, 14, 20, 0.9)';
  ctx.fillRect(0, 0, width, height);
  ctx.strokeStyle = 'rgba(232, 238, 246, 0.35)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, 0.5);
  ctx.lineTo(width, 0.5);
  ctx.stroke();

  const size = Math.max(72, Math.min(height - 16, 146));
  const top = (height - size) / 2;
  drawAttitude(ctx, 10, top, size, reading);
  const x0 = 22 + size;
  const gap = 8;
  const columns = 8;
  const col = Math.max(64, (width - x0 - 12 - gap * (columns - 1)) / columns);
  const labels = [
    ['AIRSPEED', `${Math.round(reading.airspeedKt)}`, 'KT'],
    ['ALTITUDE', `${Math.round(reading.altitudeFt)}`, 'FT'],
    ['VERT SPD', `${Math.round(reading.verticalFpm)}`, 'FT/MIN'],
    ['HEADING', String(Math.round(reading.heading)).padStart(3, '0'), 'DEG'],
  ];
  labels.forEach((parts, index) => {
    drawReadout(ctx, x0 + index * (col + gap), 14, col, height - 28, parts[0], parts[1], parts[2]);
  });
  const slipX = x0 + 4 * (col + gap);
  drawSlip(ctx, slipX, 14, col, height - 28, reading.sideslip);
  drawThrust(ctx, x0 + 5 * (col + gap), 14, col, height - 28, reading.detent);
  drawStack(ctx, x0 + 6 * (col + gap), 14, col, height - 28, reading);
  drawFlags(ctx, x0 + 7 * (col + gap), 14, col, height - 28, reading);
}

function drawAttitude(ctx, x, y, size, reading) {
  const cx = x + size / 2;
  const cy = y + size / 2;
  const radius = size / 2 - 2;
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.clip();
  ctx.translate(cx, cy);
  ctx.rotate(-reading.bank);
  const shift = horizonOffset(reading.pitch, radius);
  ctx.fillStyle = '#2f6eab';
  ctx.fillRect(-size, -size * 2 + shift, size * 2, size * 2);
  ctx.fillStyle = '#6b4a2e';
  ctx.fillRect(-size, shift, size * 2, size * 2);
  ctx.strokeStyle = '#f4f7fb';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-size, shift);
  ctx.lineTo(size, shift);
  ctx.stroke();
  ctx.restore();
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.strokeStyle = '#d7dde6';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.strokeStyle = '#f2c14e';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(cx - radius * 0.55, cy);
  ctx.lineTo(cx - radius * 0.18, cy);
  ctx.moveTo(cx + radius * 0.18, cy);
  ctx.lineTo(cx + radius * 0.55, cy);
  ctx.moveTo(cx, cy);
  ctx.lineTo(cx, cy + radius * 0.18);
  ctx.stroke();
}

function drawReadout(ctx, x, y, w, h, label, value, unit) {
  ctx.fillStyle = '#121820';
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = '#9aabc0';
  ctx.font = '12px ui-sans-serif, system-ui, sans-serif';
  ctx.fillText(label, x + 8, y + 18);
  ctx.fillStyle = '#f4f7fb';
  ctx.font = '28px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.fillText(value, x + 8, y + h * 0.62);
  ctx.fillStyle = '#9aabc0';
  ctx.font = '12px ui-sans-serif, system-ui, sans-serif';
  ctx.fillText(unit, x + 8, y + h - 12);
}

function drawSlip(ctx, x, y, w, h, beta) {
  ctx.fillStyle = '#121820';
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = '#9aabc0';
  ctx.font = '12px ui-sans-serif, system-ui, sans-serif';
  ctx.fillText('SLIP', x + 8, y + 18);
  const mid = x + w / 2;
  const tube = y + h * 0.62;
  ctx.strokeStyle = '#d7dde6';
  ctx.strokeRect(x + 10, tube - 10, w - 20, 20);
  const ball = slipOffset(beta, (w - 20) / 2 - 8);
  ctx.fillStyle = '#f4f7fb';
  ctx.beginPath();
  ctx.arc(mid + ball, tube, 6, 0, Math.PI * 2);
  ctx.fill();
}

function drawThrust(ctx, x, y, w, h, detent) {
  ctx.fillStyle = '#121820';
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = '#9aabc0';
  ctx.font = '12px ui-sans-serif, system-ui, sans-serif';
  ctx.fillText('THRUST', x + 8, y + 18);
  ctx.fillStyle = '#f4f7fb';
  ctx.font = '28px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.fillText(String(detent), x + 8, y + 52);
  const left = x + 8;
  const right = x + w - 8;
  const span = (right - left) / 10;
  for (let i = 0; i <= 10; i += 1) {
    ctx.fillStyle = i <= detent ? '#f2c14e' : '#2a3544';
    ctx.fillRect(left + i * span - 2, y + h - 28, 4, 16);
  }
}

function drawStack(ctx, x, y, w, h, reading) {
  ctx.fillStyle = '#121820';
  ctx.fillRect(x, y, w, h);
  const rows = [
    ['FLAPS', reading.flapText],
    ['GEAR', reading.gearText],
    ['BRAKES', reading.brakes > 0 ? 'SET' : 'OFF'],
    ['TRIM', reading.elevatorTrim.toFixed(2)],
    ['WIND', reading.windText || 'CALM'],
  ];
  if (reading.speedbrakeText) rows.splice(4, 0, ['SPD BRK', reading.speedbrakeText]);
  ctx.font = '13px ui-sans-serif, system-ui, sans-serif';
  rows.forEach((row, index) => {
    const line = y + 22 + index * ((h - 16) / rows.length);
    ctx.fillStyle = '#9aabc0';
    ctx.fillText(row[0], x + 8, line);
    ctx.fillStyle = '#f4f7fb';
    ctx.fillText(row[1], x + 68, line);
  });
}

function drawFlags(ctx, x, y, w, h, reading) {
  ctx.fillStyle = '#121820';
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = '#9aabc0';
  ctx.font = '12px ui-sans-serif, system-ui, sans-serif';
  ctx.fillText('STALL', x + 8, y + 18);
  ctx.beginPath();
  ctx.arc(x + 28, y + 48, 12, 0, Math.PI * 2);
  ctx.fillStyle = reading.stalled ? '#ff3b30' : '#3a2424';
  ctx.fill();
  ctx.fillStyle = '#9aabc0';
  if (reading.distanceNm != null) {
    const bearing = String(Math.round(reading.bearingDeg)).padStart(3, '0');
    ctx.fillText(`${bearing}°`, x + 8, y + h * 0.62);
    ctx.fillText(`${reading.distanceNm.toFixed(1)} NM`, x + 8, y + h * 0.62 + 16);
  }
  ctx.fillText(reading.camera === 'cockpit' ? 'COCKPIT' : 'CHASE', x + 8, y + h - 16);
}
