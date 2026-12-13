// Navigation log and vertical profile for the cockpit companion.
//
// Real flight plans follow airways, named waypoints and ATC routings. The
// simulation flies a pure great circle, so the fixes here are the points
// where the route crosses every 10th meridian (or parallel, on north–south
// routes) — the way positions are reported on oceanic tracks — plus the top
// of climb and the top of descent. Demonstration only; see docs/math.md §12.

import type { LatLng } from "./types";
import type { FlightPlan } from "./plan";
import { sampleProfile, type FlightProfile } from "./performance";
import { interpolateGreatCircle, normalizeLng, unwrapLongitudes } from "./route";

export type NavFixKind = "departure" | "toc" | "checkpoint" | "tod" | "arrival";

export interface NavFix {
  /** ICAO code of an airport, "T/C", "T/D", or a position such as "5230N 02000W". */
  name: string;
  kind: NavFixKind;
  position: LatLng;
  /** Distance from the departure airport along the route, km. */
  distanceKm: number;
  /** Seconds into the timeline at which the aircraft passes the fix. */
  elapsedSec: number;
  altitudeFt: number;
}

export interface RouteCrossing {
  /** Fraction of the route (by distance) at the crossing, 0–1. */
  fraction: number;
  position: LatLng;
  axis: "meridian" | "parallel";
}

/** Checkpoints closer than this to either airport are left out (departure and arrival clutter). */
const MIN_FIX_SPACING_KM = 150;

/**
 * Seconds into the timeline at which the aircraft has flown `distanceKm`
 * along the route. Distance only grows once the takeoff roll starts, so a
 * bisection over the airborne part of the timeline finds it (to 0.5 s).
 */
export function timeAtDistance(profile: FlightProfile, distanceKm: number): number {
  if (distanceKm <= 0) return profile.takeoffSec;
  if (distanceKm >= profile.distanceKm) return profile.landingSec;
  let lo = profile.takeoffSec;
  let hi = profile.landingSec;
  while (hi - lo > 0.5) {
    const mid = (lo + hi) / 2;
    if (sampleProfile(profile, mid).distanceKm < distanceKm) lo = mid;
    else hi = mid;
  }
  return hi;
}

/**
 * Where the great circle a → b crosses every `stepDeg`-th meridian — or,
 * for routes that run more north–south than east–west, every `stepDeg`-th
 * parallel. Works across the antimeridian.
 */
export function routeCrossings(a: LatLng, b: LatLng, stepDeg = 10, samples = 720): RouteCrossing[] {
  const points = Array.from({ length: samples + 1 }, (_, i) => interpolateGreatCircle(a, b, i / samples));
  const unwrapped = unwrapLongitudes(points);
  const midLatRad = (points[Math.floor(samples / 2)].lat * Math.PI) / 180;
  const eastWest =
    Math.abs(unwrapped[samples].lng - unwrapped[0].lng) * Math.cos(midLatRad) >= Math.abs(b.lat - a.lat);
  const axis: RouteCrossing["axis"] = eastWest ? "meridian" : "parallel";

  // The coordinate that is tracked, continuous along the route.
  const coordAt = (f: number, nearLng: number): number => {
    const p = interpolateGreatCircle(a, b, f);
    return eastWest ? p.lng + 360 * Math.round((nearLng - p.lng) / 360) : p.lat;
  };

  const crossings: RouteCrossing[] = [];
  for (let i = 1; i <= samples; i++) {
    const v0 = eastWest ? unwrapped[i - 1].lng : unwrapped[i - 1].lat;
    const v1 = eastWest ? unwrapped[i].lng : unwrapped[i].lat;
    if (v0 === v1) continue;
    const first = Math.ceil(Math.min(v0, v1) / stepDeg);
    const last = Math.floor(Math.max(v0, v1) / stepDeg);
    for (let k = first; k <= last; k++) {
      const line = k * stepDeg + 0; // + 0 turns −0 into 0
      // Count a line exactly on a sample once: when the route arrives at it.
      if (line === v0) continue;
      let lo = (i - 1) / samples;
      let hi = i / samples;
      const rising = v1 > v0;
      for (let iter = 0; iter < 40; iter++) {
        const mid = (lo + hi) / 2;
        const v = coordAt(mid, unwrapped[i - 1].lng);
        if (v < line === rising) lo = mid;
        else hi = mid;
      }
      const fraction = (lo + hi) / 2;
      const p = interpolateGreatCircle(a, b, fraction);
      const position = eastWest ? { lat: p.lat, lng: normalizeLng(line) } : { lat: line, lng: p.lng };
      crossings.push({ fraction, position, axis });
    }
  }
  return crossings;
}

/** "5230N 02000W": degrees and minutes, the compact way positions appear in flight plans. */
export function formatLatLng(p: LatLng): string {
  const part = (value: number, degreeDigits: number, positive: string, negative: string) => {
    const abs = Math.abs(value);
    let deg = Math.floor(abs);
    let min = Math.round((abs - deg) * 60);
    if (min === 60) {
      deg += 1;
      min = 0;
    }
    const hemisphere = value < 0 && (deg > 0 || min > 0) ? negative : positive;
    return `${String(deg).padStart(degreeDigits, "0")}${String(min).padStart(2, "0")}${hemisphere}`;
  };
  return `${part(p.lat, 2, "N", "S")} ${part(p.lng, 3, "E", "W")}`;
}

/** Departure, top of climb, the route checkpoints, top of descent and arrival — in flight order. */
export function navLog(plan: FlightPlan, stepDeg = 10): NavFix[] {
  const { profile, origin, destination, distanceKm } = plan;
  const along = (km: number) =>
    interpolateGreatCircle(origin.position, destination.position, distanceKm > 0 ? km / distanceKm : 0);
  const fix = (name: string, kind: NavFixKind, km: number, elapsedSec: number, position: LatLng = along(km)): NavFix => ({
    name,
    kind,
    position,
    distanceKm: km,
    elapsedSec,
    altitudeFt: sampleProfile(profile, elapsedSec).altitudeFt,
  });

  const fixes: NavFix[] = [
    fix(origin.icao, "departure", 0, profile.takeoffSec, origin.position),
    fix("T/C", "toc", profile.topOfClimbKm, profile.topOfClimbSec),
    fix("T/D", "tod", profile.topOfDescentKm, profile.topOfDescentSec),
    {
      name: destination.icao,
      kind: "arrival",
      position: destination.position,
      distanceKm,
      elapsedSec: profile.landingSec,
      altitudeFt: destination.elevationFt,
    },
  ];
  for (const c of routeCrossings(origin.position, destination.position, stepDeg)) {
    const km = c.fraction * distanceKm;
    if (km < MIN_FIX_SPACING_KM || distanceKm - km < MIN_FIX_SPACING_KM) continue;
    fixes.push(fix(formatLatLng(c.position), "checkpoint", km, timeAtDistance(profile, km), c.position));
  }
  return fixes.sort((x, y) => x.distanceKm - y.distanceKm || x.elapsedSec - y.elapsedSec);
}

export interface ProfilePoint {
  elapsedSec: number;
  distanceKm: number;
  altitudeFt: number;
}

/**
 * The vertical profile from the start of the takeoff roll to touchdown, as
 * altitude over distance: `pointsPerLeg` samples inside every leg, so the
 * corners at the top of climb and top of descent stay sharp.
 */
export function verticalProfile(profile: FlightProfile, pointsPerLeg = 8): ProfilePoint[] {
  const points: ProfilePoint[] = [];
  for (const leg of profile.legs) {
    const start = Math.max(leg.startSec, profile.takeoffSec);
    const end = Math.min(leg.startSec + leg.durationSec, profile.landingSec);
    if (end <= start) continue;
    for (let i = 0; i <= pointsPerLeg; i++) {
      const t = start + ((end - start) * i) / pointsPerLeg;
      const s = sampleProfile(profile, t);
      const last = points.at(-1);
      if (last && Math.abs(last.elapsedSec - t) < 1e-6) continue;
      points.push({ elapsedSec: t, distanceKm: s.distanceKm, altitudeFt: s.altitudeFt });
    }
  }
  return points;
}
