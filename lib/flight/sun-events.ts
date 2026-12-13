// Sunrise and sunset as seen from the aircraft.
//
// A passenger at 11 km altitude sees the sun earlier and longer than someone
// on the ground: the horizon dips by ~3° at cruise altitude. Combined with the
// aircraft's own motion (an eastbound night flight "runs into" the sunrise),
// the next sunrise or sunset is found by stepping along the planned
// trajectory and refining each crossing by bisection.

import type { LatLng } from "./types";
import type { FlightPlan } from "./plan";
import { computeFlightState } from "./simulate";
import { solarElevationDeg, subsolarPoint } from "./sun";
import { EARTH_RADIUS_KM } from "./route";

/** Refraction (~0.57°) plus the sun's semi-diameter (~0.27°) at the horizon. */
const HORIZON_CORRECTION_DEG = 0.833;

/**
 * Geometric dip of the visible horizon below the astronomical horizon for an
 * observer at the given altitude (≈ 3.4° at 37,000 ft), in degrees.
 */
export function horizonDipDeg(altitudeFt: number): number {
  const h = Math.max(0, altitudeFt) * 0.0003048; // km
  return (Math.acos(EARTH_RADIUS_KM / (EARTH_RADIUS_KM + h)) * 180) / Math.PI;
}

/** Solar elevation at which the sun's upper rim touches the visible horizon. */
export function sunriseElevationDeg(altitudeFt: number): number {
  return -(horizonDipDeg(altitudeFt) + HORIZON_CORRECTION_DEG);
}

/** How far the sun stands above the visible horizon, degrees (negative = set). */
export function sunAboveHorizonDeg(position: LatLng, altitudeFt: number, unixSec: number): number {
  return solarElevationDeg(position, subsolarPoint(unixSec)) - sunriseElevationDeg(altitudeFt);
}

export interface SunEvent {
  type: "sunrise" | "sunset";
  /** Seconds into the flight timeline. */
  elapsedSec: number;
  unix: number;
  position: LatLng;
}

/** How far the sun stands above the horizon seen from the aircraft at a point of the timeline, degrees. */
export function sunMarginAt(plan: FlightPlan, elapsedSec: number): number {
  const state = computeFlightState(plan, elapsedSec, 1, false);
  const position = state.currentPosition ?? plan.origin.position;
  return sunAboveHorizonDeg(position, state.altitudeFt, plan.timelineStartUnix + elapsedSec);
}

export interface SunSample {
  elapsedSec: number;
  /** Sun above the visible horizon, degrees (negative = below). */
  sunDeg: number;
}

/**
 * The sun as seen from the aircraft at `samples` evenly spaced points of the
 * timeline (boarding to on-block): the outside light along the whole flight.
 */
export function sunAlongFlight(plan: FlightPlan, samples = 97): SunSample[] {
  const total = plan.profile.totalSec;
  const n = Math.max(2, samples);
  return Array.from({ length: n }, (_, i) => {
    const elapsedSec = (total * i) / (n - 1);
    return { elapsedSec, sunDeg: sunMarginAt(plan, elapsedSec) };
  });
}

/**
 * Every sunrise and sunset along the whole flight timeline (boarding to
 * on-block), in order. `stepSec` bounds how short a day or night may be and
 * still be detected; 5 minutes is plenty for airliner speeds.
 */
export function sunEventsForFlight(plan: FlightPlan, stepSec = 300): SunEvent[] {
  const total = plan.profile.totalSec;
  const events: SunEvent[] = [];
  let prevT = 0;
  let prevMargin = sunMarginAt(plan, 0);
  for (let t = Math.min(stepSec, total); prevT < total; t = Math.min(t + stepSec, total)) {
    const margin = sunMarginAt(plan, t);
    if (prevMargin <= 0 !== margin <= 0) {
      // Bisection to ~5 s.
      let lo = prevT;
      let hi = t;
      let loMargin = prevMargin;
      while (hi - lo > 5) {
        const mid = (lo + hi) / 2;
        const m = sunMarginAt(plan, mid);
        if (loMargin <= 0 === m <= 0) {
          lo = mid;
          loMargin = m;
        } else hi = mid;
      }
      const at = (lo + hi) / 2;
      const state = computeFlightState(plan, at, 1, false);
      events.push({
        type: margin > 0 ? "sunrise" : "sunset",
        elapsedSec: at,
        unix: plan.timelineStartUnix + at,
        position: state.currentPosition ?? plan.origin.position,
      });
    }
    prevT = t;
    prevMargin = margin;
  }
  return events;
}

/** The first event after `elapsedSec`, if any. */
export function nextSunEvent(events: readonly SunEvent[], elapsedSec: number): SunEvent | null {
  return events.find((e) => e.elapsedSec > elapsedSec) ?? null;
}

/** The sun is this far below the horizon at the end of civil twilight, degrees. */
const CIVIL_TWILIGHT_DEG = -6;

/**
 * Flight time (takeoff to touchdown) flown in darkness, seconds: while the
 * sun is more than 6° below the horizon at the aircraft — the end of civil
 * twilight, the usual definition of night for pilots' logbooks. Integrated
 * in `stepSec` steps.
 */
export function nightFlightSec(plan: FlightPlan, stepSec = 60): number {
  const { takeoffSec, landingSec } = plan.profile;
  let night = 0;
  for (let t = takeoffSec; t < landingSec; t += stepSec) {
    const dt = Math.min(stepSec, landingSec - t);
    const mid = t + dt / 2;
    const state = computeFlightState(plan, mid, 1, false);
    const position = state.currentPosition ?? plan.origin.position;
    if (solarElevationDeg(position, subsolarPoint(plan.timelineStartUnix + mid)) < CIVIL_TWILIGHT_DEG) night += dt;
  }
  return night;
}
