// Route line for the map: the great circle as a polyline with unwrapped
// longitudes (so a Tokyo–San Francisco route crosses the date line instead
// of circling the globe the wrong way), plus the bookkeeping needed to draw
// "flown" and "remaining" parts with a line gradient.
//
// MapLibre's `line-progress` is measured in projected (Web Mercator) length,
// not in kilometres, so a distance along the route must be converted before
// it can drive the gradient. See docs/math.md §10.

import type { LatLng } from "@/lib/flight/types";
import { greatCirclePoints, haversineKm, unwrapLongitudes } from "@/lib/flight/route";

export interface RouteGeometry {
  /** [lng, lat] pairs with unwrapped longitudes. */
  coordinates: [number, number][];
  /** Cumulative great-circle distance at each vertex, km. */
  cumulativeKm: number[];
  /** Cumulative Web Mercator length at each vertex (world = 1 × 1). */
  cumulativeMercator: number[];
  totalKm: number;
  totalMercator: number;
}

export function mercatorY(latDeg: number): number {
  const lat = Math.max(-85.051129, Math.min(85.051129, latDeg));
  const phi = (lat * Math.PI) / 180;
  return (1 - Math.log(Math.tan(Math.PI / 4 + phi / 2)) / Math.PI) / 2;
}

export function buildRouteGeometry(origin: LatLng, destination: LatLng, segments = 256): RouteGeometry {
  const points = unwrapLongitudes(greatCirclePoints(origin, destination, segments));
  const coordinates = points.map((p) => [p.lng, p.lat] as [number, number]);
  const cumulativeKm = [0];
  const cumulativeMercator = [0];
  for (let i = 1; i < points.length; i++) {
    cumulativeKm.push(cumulativeKm[i - 1] + haversineKm(points[i - 1], points[i]));
    const dx = (points[i].lng - points[i - 1].lng) / 360;
    const dy = mercatorY(points[i].lat) - mercatorY(points[i - 1].lat);
    cumulativeMercator.push(cumulativeMercator[i - 1] + Math.hypot(dx, dy));
  }
  return {
    coordinates,
    cumulativeKm,
    cumulativeMercator,
    totalKm: cumulativeKm[cumulativeKm.length - 1],
    totalMercator: cumulativeMercator[cumulativeMercator.length - 1],
  };
}

/** Fraction of the projected line length (MapLibre's `line-progress`) at `km` along the route. */
export function lineProgressAtKm(route: RouteGeometry, km: number): number {
  const { cumulativeKm, cumulativeMercator, totalKm, totalMercator } = route;
  if (totalKm <= 0 || totalMercator <= 0) return 0;
  if (km <= 0) return 0;
  if (km >= totalKm) return 1;
  // Binary search for the segment containing km.
  let lo = 0;
  let hi = cumulativeKm.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (cumulativeKm[mid] <= km) lo = mid;
    else hi = mid;
  }
  const f = (km - cumulativeKm[lo]) / (cumulativeKm[hi] - cumulativeKm[lo] || 1);
  return (cumulativeMercator[lo] + f * (cumulativeMercator[hi] - cumulativeMercator[lo])) / totalMercator;
}

/**
 * Shifts a longitude by whole turns so it lies within 180° of `reference`.
 * Keeps markers and the camera on the same "copy" of the world as an
 * unwrapped route line.
 */
export function nearestLongitude(lng: number, reference: number): number {
  let out = lng;
  while (out - reference > 180) out -= 360;
  while (out - reference < -180) out += 360;
  return out;
}
