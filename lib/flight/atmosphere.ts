// International Standard Atmosphere (ISA) helpers.
//
// The moving map shows "outside temperature", the cockpit companion shows
// SAT, TAS and Mach. All of these are derived from altitude with the ISA model
// (ICAO Doc 7488): a linear temperature lapse in the troposphere and a constant
// −56.5 °C in the lower stratosphere. Real weather deviates from ISA by
// ±20 °C or more — this is a model for display, not a weather service.
// See docs/math.md §8.

/** ISA sea-level temperature, °C. */
export const ISA_SEA_LEVEL_TEMP_C = 15;
/** ISA tropospheric lapse rate: 6.5 °C per 1000 m ≈ 1.98 °C per 1000 ft. */
export const ISA_LAPSE_RATE_C_PER_FT = 0.0019812;
/** Geopotential altitude of the ISA tropopause, ft (11 000 m). */
export const TROPOPAUSE_FT = 36089;
/** ISA temperature at and above the tropopause, °C. */
export const ISA_TROPOPAUSE_TEMP_C = -56.5;

const KELVIN = 273.15;
/** Speed of sound per √K, in knots: a = 38.967854 · √T. */
const SPEED_OF_SOUND_KTS_PER_SQRT_K = 38.967854;
/** Exponent of the density/temperature relation in the troposphere (g/(R·L) − 1). */
const DENSITY_EXPONENT = 4.2559;
/** Scale height of the isothermal lower stratosphere, ft. */
const STRATOSPHERE_SCALE_HEIGHT_FT = 20806;

/** Static air temperature in °C at a pressure altitude (ft). */
export function isaTemperatureC(altitudeFt: number): number {
  if (altitudeFt >= TROPOPAUSE_FT) return ISA_TROPOPAUSE_TEMP_C;
  return ISA_SEA_LEVEL_TEMP_C - ISA_LAPSE_RATE_C_PER_FT * altitudeFt;
}

/** Speed of sound in knots at a pressure altitude (ft). 661.5 kt at sea level. */
export function speedOfSoundKts(altitudeFt: number): number {
  return SPEED_OF_SOUND_KTS_PER_SQRT_K * Math.sqrt(isaTemperatureC(altitudeFt) + KELVIN);
}

/** Air density relative to sea level (σ = ρ/ρ₀), dimensionless. */
export function densityRatio(altitudeFt: number): number {
  const t0 = ISA_SEA_LEVEL_TEMP_C + KELVIN;
  if (altitudeFt <= TROPOPAUSE_FT) {
    const t = isaTemperatureC(altitudeFt) + KELVIN;
    return (t / t0) ** DENSITY_EXPONENT;
  }
  const sigmaTropopause = ((ISA_TROPOPAUSE_TEMP_C + KELVIN) / t0) ** DENSITY_EXPONENT;
  return sigmaTropopause * Math.exp(-(altitudeFt - TROPOPAUSE_FT) / STRATOSPHERE_SCALE_HEIGHT_FT);
}

/** True airspeed for a Mach number at a pressure altitude. */
export function tasFromMach(mach: number, altitudeFt: number): number {
  return mach * speedOfSoundKts(altitudeFt);
}

/** Mach number for a true airspeed at a pressure altitude. */
export function machFromTas(tasKts: number, altitudeFt: number): number {
  return tasKts / speedOfSoundKts(altitudeFt);
}

/**
 * True airspeed for an indicated airspeed, using the equivalent-airspeed
 * approximation TAS = IAS / √σ (no compressibility correction — good to a few
 * percent below Mach 0.8, plenty for a display).
 */
export function tasFromIas(iasKts: number, altitudeFt: number): number {
  return iasKts / Math.sqrt(densityRatio(altitudeFt));
}

/** Indicated airspeed for a true airspeed (inverse of `tasFromIas`, same approximation). */
export function iasFromTas(tasKts: number, altitudeFt: number): number {
  return tasKts * Math.sqrt(densityRatio(altitudeFt));
}

/**
 * Total air temperature: the static temperature plus ram heating,
 * TAT = SAT · (1 + 0.2 · M²) in kelvin (recovery factor 1).
 */
export function totalAirTemperatureC(staticTempC: number, mach: number): number {
  return (staticTempC + KELVIN) * (1 + 0.2 * mach * mach) - KELVIN;
}
