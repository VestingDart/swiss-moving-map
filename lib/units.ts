// Unit conversion and display formatting.
//
// The flight model works in aviation units (feet, knots, nautical miles are
// implicit in knots) and kilometres. Passengers see metric or imperial units;
// the cockpit always sees aviation units.

import type { Lang } from "@/lib/flight/types";
import { formatNumber } from "@/lib/i18n";

export type UnitSystem = "metric" | "imperial";

export const M_PER_FT = 0.3048;
export const KM_PER_NM = 1.852;
export const KM_PER_MI = 1.609344;

export const ftToM = (ft: number): number => ft * M_PER_FT;
export const ktToKmh = (kt: number): number => kt * KM_PER_NM;
export const ktToMph = (kt: number): number => (kt * KM_PER_NM) / KM_PER_MI;
export const kmToMi = (km: number): number => km / KM_PER_MI;
export const kmToNm = (km: number): number => km / KM_PER_NM;
export const cToF = (c: number): number => (c * 9) / 5 + 32;

export interface Quantity {
  value: string;
  unit: string;
}

/** Rounds to the nearest multiple of `step`. */
const roundTo = (x: number, step: number): number => Math.round(x / step) * step;

export function altitude(lang: Lang, ft: number, system: UnitSystem): Quantity {
  return system === "metric"
    ? { value: formatNumber(lang, roundTo(ftToM(Math.max(0, ft)), 10)), unit: "m" }
    : { value: formatNumber(lang, roundTo(Math.max(0, ft), 10)), unit: "ft" };
}

export function speed(lang: Lang, kt: number, system: UnitSystem): Quantity {
  return system === "metric"
    ? { value: formatNumber(lang, roundTo(ktToKmh(Math.max(0, kt)), 1)), unit: "km/h" }
    : { value: formatNumber(lang, roundTo(ktToMph(Math.max(0, kt)), 1)), unit: "mph" };
}

export function distance(lang: Lang, km: number, system: UnitSystem): Quantity {
  const value = system === "metric" ? km : kmToMi(km);
  return { value: formatNumber(lang, Math.max(0, Math.round(value))), unit: system === "metric" ? "km" : "mi" };
}

export function temperature(lang: Lang, c: number, system: UnitSystem): Quantity {
  const value = system === "metric" ? c : cToF(c);
  // "−56" with a real minus sign reads better on a display than a hyphen.
  const rounded = Math.round(value);
  const text = formatNumber(lang, Math.abs(rounded));
  return { value: rounded < 0 ? `−${text}` : text, unit: system === "metric" ? "°C" : "°F" };
}

/** "−56 °C", joined by a no-break space so the unit never wraps onto its own line. */
export const formatQuantity = (q: Quantity): string => `${q.value}\u00a0${q.unit}`;

/** Flight level for the cockpit: "FL370", or "12 500 ft" below the transition altitude. */
export function flightLevel(ft: number, transitionAltitudeFt = 18_000): string {
  if (ft >= transitionAltitudeFt) return `FL${String(Math.round(ft / 100)).padStart(3, "0")}`;
  return `${Math.round(ft / 10) * 10} ft`;
}
