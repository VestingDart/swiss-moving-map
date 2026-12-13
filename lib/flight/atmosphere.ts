// International Standard Atmosphere (ISA) helpers.
//
// The moving map shows "outside temperature", the cockpit companion shows
// SAT, TAT, TAS, IAS and Mach. All of these are derived from altitude with the
// ISA model (ICAO Doc 7488): a linear temperature lapse in the troposphere and
// a constant −56.5 °C in the lower stratosphere. Real weather deviates from ISA by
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
/** Exponent of the pressure/temperature relation in the troposphere, g/(R·L). */
const PRESSURE_EXPONENT = 5.2559;
/** Exponent of the density/temperature relation in the troposphere (g/(R·L) − 1). */
const DENSITY_EXPONENT = PRESSURE_EXPONENT - 1;
/** Scale height of the isothermal lower stratosphere (pressure and density alike), ft. */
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

/** Static pressure relative to sea level (δ = p/p₀), dimensionless. */
export function pressureRatio(altitudeFt: number): number {
  const t0 = ISA_SEA_LEVEL_TEMP_C + KELVIN;
  if (altitudeFt <= TROPOPAUSE_FT) {
    const t = isaTemperatureC(altitudeFt) + KELVIN;
    return (t / t0) ** PRESSURE_EXPONENT;
  }
  const deltaTropopause = ((ISA_TROPOPAUSE_TEMP_C + KELVIN) / t0) ** PRESSURE_EXPONENT;
  return deltaTropopause * Math.exp(-(altitudeFt - TROPOPAUSE_FT) / STRATOSPHERE_SCALE_HEIGHT_FT);
}

/** True airspeed for a Mach number at a pressure altitude. */
export function tasFromMach(mach: number, altitudeFt: number): number {
  return mach * speedOfSoundKts(altitudeFt);
}

/** Mach number for a true airspeed at a pressure altitude. */
export function machFromTas(tasKts: number, altitudeFt: number): number {
  return tasKts / speedOfSoundKts(altitudeFt);
}

/** Speed of sound at ISA sea level, kt: the reference of the airspeed indicator. */
const SEA_LEVEL_SPEED_OF_SOUND_KTS = SPEED_OF_SOUND_KTS_PER_SQRT_K * Math.sqrt(ISA_SEA_LEVEL_TEMP_C + KELVIN);

/** Impact pressure over static pressure at a Mach number (subsonic, isentropic flow). */
function impactPressureRatio(mach: number): number {
  return (1 + 0.2 * mach * mach) ** 3.5 - 1;
}

/** Mach number for an impact-over-static pressure ratio (inverse of `impactPressureRatio`). */
function machFromImpactPressureRatio(ratio: number): number {
  return Math.sqrt(5 * ((ratio + 1) ** (2 / 7) - 1));
}

/**
 * Calibrated airspeed for a Mach number at a pressure altitude: the speed an
 * airspeed indicator calibrated for sea level shows for the impact pressure
 * the aircraft feels. Includes compressibility (St Venant), so M0.82 at FL380
 * reads ~261 kt, as on a real airliner. Subsonic only.
 */
export function casFromMach(mach: number, altitudeFt: number): number {
  const impactOverSeaLevelPressure = pressureRatio(altitudeFt) * impactPressureRatio(mach);
  return SEA_LEVEL_SPEED_OF_SOUND_KTS * machFromImpactPressureRatio(impactOverSeaLevelPressure);
}

/** Mach number for a calibrated airspeed at a pressure altitude (inverse of `casFromMach`). */
export function machFromCas(casKts: number, altitudeFt: number): number {
  const impactOverSeaLevelPressure = impactPressureRatio(casKts / SEA_LEVEL_SPEED_OF_SOUND_KTS);
  return machFromImpactPressureRatio(impactOverSeaLevelPressure / pressureRatio(altitudeFt));
}

/**
 * True airspeed for an indicated airspeed. The simulation has no instrument
 * or position error, so indicated equals calibrated airspeed.
 */
export function tasFromIas(iasKts: number, altitudeFt: number): number {
  return machFromCas(iasKts, altitudeFt) * speedOfSoundKts(altitudeFt);
}

/** Indicated airspeed for a true airspeed (inverse of `tasFromIas`). */
export function iasFromTas(tasKts: number, altitudeFt: number): number {
  return casFromMach(machFromTas(tasKts, altitudeFt), altitudeFt);
}

/**
 * Total air temperature: the static temperature plus ram heating,
 * TAT = SAT · (1 + 0.2 · M²) in kelvin (recovery factor 1).
 */
export function totalAirTemperatureC(staticTempC: number, mach: number): number {
  return (staticTempC + KELVIN) * (1 + 0.2 * mach * mach) - KELVIN;
}
