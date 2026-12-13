import type { FlightPhase } from "./types";
import {
  aircraftForDistance,
  buildFlightProfile,
  type FlightProfile,
  type ProfileOptions,
} from "./performance";
import { cruiseAltitudeForDistance } from "./route";

export interface PhaseSegment {
  phase: FlightPhase;
  /** Start as a share of the whole timeline (boarding → on-block), 0–100. Time-based. */
  startPct: number;
  /** End as a share of the whole timeline, 0–100. Time-based. */
  endPct: number;
  durationMinutes: number;
  startSec: number;
  endSec: number;
  startDistanceKm: number;
  endDistanceKm: number;
  startAltitudeFt: number;
  endAltitudeFt: number;
}

/** Order in which phases occur in a normal flight. */
export const PHASE_ORDER: readonly FlightPhase[] = [
  "AT_GATE",
  "TAXI_OUT",
  "TAKEOFF",
  "CLIMB",
  "CRUISE",
  "DESCENT",
  "APPROACH",
  "LANDING",
  "TAXI_IN",
];

/**
 * Collapses a flight profile's legs into one segment per flight phase.
 * Percentages are shares of the total timeline *time*, which is what a
 * timeline bar needs (distance-based progress lives in the flight state).
 */
export function phaseTimelineFromProfile(profile: FlightProfile): PhaseSegment[] {
  const total = profile.totalSec;
  const segments: PhaseSegment[] = [];

  for (const leg of profile.legs) {
    const endSec = leg.startSec + leg.durationSec;
    const endKm = leg.startKm + leg.distanceKm;
    const last = segments.at(-1);
    if (last && last.phase === leg.phase) {
      last.endSec = endSec;
      last.endDistanceKm = endKm;
      last.endAltitudeFt = leg.endAltFt;
    } else {
      segments.push({
        phase: leg.phase,
        startPct: 0,
        endPct: 0,
        durationMinutes: 0,
        startSec: leg.startSec,
        endSec,
        startDistanceKm: leg.startKm,
        endDistanceKm: endKm,
        startAltitudeFt: leg.startAltFt,
        endAltitudeFt: leg.endAltFt,
      });
    }
  }

  for (const s of segments) {
    s.startPct = (s.startSec / total) * 100;
    s.endPct = (s.endSec / total) * 100;
    s.durationMinutes = (s.endSec - s.startSec) / 60;
  }
  // Pin the ends against floating-point drift.
  segments[0].startPct = 0;
  segments[segments.length - 1].endPct = 100;
  return segments;
}

/**
 * Builds a timeline of flight phases for a given route distance.
 *
 * Uses the simulation's flight profile with the cruise altitude from
 * `cruiseAltitudeForDistance` and a matching aircraft category. Pass options
 * (airport elevations, wind, …) to get exactly the timeline the simulation
 * will fly for a concrete route.
 */
export function buildPhaseTimeline(
  distanceKm: number,
  options: Partial<ProfileOptions> = {},
): PhaseSegment[] {
  const profile = buildFlightProfile(distanceKm, {
    cruiseAltitudeFt: options.cruiseAltitudeFt ?? cruiseAltitudeForDistance(distanceKm),
    aircraft: options.aircraft ?? aircraftForDistance(distanceKm),
    originElevationFt: options.originElevationFt,
    destinationElevationFt: options.destinationElevationFt,
    windComponentKts: options.windComponentKts,
  });
  return phaseTimelineFromProfile(profile);
}

/** The phase segment active at `elapsedSec` (clamped to the timeline). */
export function segmentAt(segments: PhaseSegment[], elapsedSec: number): PhaseSegment {
  for (const s of segments) {
    if (elapsedSec < s.endSec) return s;
  }
  return segments[segments.length - 1];
}

/** True for phases in which passengers must be seated with seatbelts fastened. */
export function seatbeltSignOn(phase: FlightPhase, altitudeFt: number, airportElevationFt = 0): boolean {
  switch (phase) {
    case "TAXI_OUT":
    case "TAKEOFF":
    case "APPROACH":
    case "LANDING":
    case "TAXI_IN":
      return true;
    case "CLIMB":
    case "DESCENT":
      // Typical airline practice: sign stays on below ~10 000 ft above the airport.
      return altitudeFt < airportElevationFt + 10000;
    default:
      return false;
  }
}
