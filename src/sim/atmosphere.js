// International Standard Atmosphere through the tropopause, with an
// isothermal layer above 11 km so density stays defined.
// Altitude is geometric height in meters. Sea-level density is 1.225 kg/m³.

export const SEA_LEVEL_DENSITY = 1.225;
export const SEA_LEVEL_TEMPERATURE = 288.15;
export const SEA_LEVEL_PRESSURE = 101325;
export const LAPSE_RATE = 0.0065;
export const TROPOPAUSE_M = 11000;
export const TROPOPAUSE_TEMPERATURE = 216.65;
export const GAS_CONSTANT = SEA_LEVEL_PRESSURE / (SEA_LEVEL_DENSITY * SEA_LEVEL_TEMPERATURE);

const GRAVITY = 9.80665;
const EXPONENT = GRAVITY / (GAS_CONSTANT * LAPSE_RATE);

function troposphere(altitude) {
  const temperature = SEA_LEVEL_TEMPERATURE - LAPSE_RATE * altitude;
  const pressure = SEA_LEVEL_PRESSURE * (temperature / SEA_LEVEL_TEMPERATURE) ** EXPONENT;
  const density = pressure / (GAS_CONSTANT * temperature);
  return { temperature, pressure, density, densityRatio: density / SEA_LEVEL_DENSITY };
}

const tropopause = troposphere(TROPOPAUSE_M);

// gamma = 1.4. The gas constant is the ISA sea-level value already used above.
export function speedOfSound(temperature) {
  const kelvin = Math.max(1, Number(temperature) || 0);
  return Math.sqrt(1.4 * GAS_CONSTANT * kelvin);
}

export function machNumber(airspeed, temperature) {
  return Math.max(0, airspeed) / speedOfSound(temperature);
}

export function atmosphere(altitudeMeters) {
  const altitude = Number.isFinite(altitudeMeters) ? altitudeMeters : 0;
  if (altitude <= TROPOPAUSE_M) return troposphere(altitude);

  const temperature = TROPOPAUSE_TEMPERATURE;
  const pressure = tropopause.pressure * Math.exp(
    (-GRAVITY * (altitude - TROPOPAUSE_M)) / (GAS_CONSTANT * temperature),
  );
  const density = pressure / (GAS_CONSTANT * temperature);
  return { temperature, pressure, density, densityRatio: density / SEA_LEVEL_DENSITY };
}
