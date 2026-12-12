// Sun position: where on Earth the sun stands overhead at a given moment,
// and how high it is above the horizon anywhere else.
//
// Low-precision solar coordinates (Astronomical Almanac, "low precision
// formulas for the Sun"): accurate to ~0.01° in declination for 1950–2050,
// which is far below one screen pixel on a moving map. See docs/math.md §9.

import type { LatLng } from "./types";

const toRad = (deg: number): number => (deg * Math.PI) / 180;
const toDeg = (rad: number): number => (rad * 180) / Math.PI;

/** Days since the J2000.0 epoch (2000-01-01 12:00 TT ≈ UTC). */
function daysSinceJ2000(unixSec: number): number {
  return unixSec / 86400 + 2440587.5 - 2451545.0;
}

const wrap360 = (deg: number): number => ((deg % 360) + 360) % 360;
const wrap180 = (deg: number): number => wrap360(deg + 180) - 180;

/**
 * The subsolar point: the place where the sun is exactly at the zenith.
 * Its latitude is the solar declination (±23.44° over the year), its
 * longitude moves west by 15° per hour.
 */
export function subsolarPoint(unixSec: number): LatLng {
  const n = daysSinceJ2000(unixSec);
  const meanLongitude = wrap360(280.46 + 0.9856474 * n);
  const meanAnomaly = toRad(wrap360(357.528 + 0.9856003 * n));
  const eclipticLongitude = toRad(
    meanLongitude + 1.915 * Math.sin(meanAnomaly) + 0.02 * Math.sin(2 * meanAnomaly),
  );
  const obliquity = toRad(23.439 - 0.0000004 * n);

  const declination = Math.asin(Math.sin(obliquity) * Math.sin(eclipticLongitude));
  const rightAscension = Math.atan2(
    Math.cos(obliquity) * Math.sin(eclipticLongitude),
    Math.cos(eclipticLongitude),
  );
  // Greenwich mean sidereal time in degrees.
  const gmst = wrap360(280.46061837 + 360.98564736629 * n);

  return { lat: toDeg(declination), lng: wrap180(toDeg(rightAscension) - gmst) };
}

/**
 * Elevation of the sun above the horizon (degrees, negative = below) at
 * `point`, given the subsolar point. Ignores refraction (~0.5° at the horizon).
 */
export function solarElevationDeg(point: LatLng, subsolar: LatLng): number {
  const phi = toRad(point.lat);
  const delta = toRad(subsolar.lat);
  const hourAngle = toRad(point.lng - subsolar.lng);
  const sinEl =
    Math.sin(phi) * Math.sin(delta) + Math.cos(phi) * Math.cos(delta) * Math.cos(hourAngle);
  return toDeg(Math.asin(Math.max(-1, Math.min(1, sinEl))));
}

export type DaylightState = "day" | "golden" | "twilight" | "night";

/**
 * Coarse lighting category for a solar elevation:
 * day (> 6°), golden hour (0–6°), civil/nautical twilight (−12–0°), night.
 */
export function daylightState(elevationDeg: number): DaylightState {
  if (elevationDeg > 6) return "day";
  if (elevationDeg > 0) return "golden";
  if (elevationDeg > -12) return "twilight";
  return "night";
}

/** The antisolar point (centre of the night hemisphere). */
export function antisolarPoint(subsolar: LatLng): LatLng {
  return { lat: -subsolar.lat, lng: wrap180(subsolar.lng + 180) };
}
