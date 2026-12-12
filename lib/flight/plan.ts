import type { Airport, LatLng } from "./types";
import {
  aircraftForDistance,
  buildFlightProfile,
  type AircraftProfile,
  type FlightProfile,
} from "./performance";
import { phaseTimelineFromProfile, type PhaseSegment } from "./phases";
import {
  cruiseAltitudeForDistance,
  finalBearing,
  haversineKm,
  initialBearing,
  interpolateGreatCircle,
  trackAtFraction,
} from "./route";
import { BRAND } from "@/lib/brand";

/** Everything that is fixed for one flight. Built deterministically from a few inputs. */
export interface FlightPlan {
  flightNumber: string;
  origin: Airport;
  destination: Airport;
  aircraft: AircraftProfile;
  distanceKm: number;
  initialBearingDeg: number;
  finalBearingDeg: number;
  /** Average along-track wind at cruise level, kt (+ = tailwind). */
  windComponentKts: number;
  profile: FlightProfile;
  phases: PhaseSegment[];
  /** Simulated Unix time at the start of the timeline (boarding). */
  timelineStartUnix: number;
  /** Off-block (pushback), Unix seconds. */
  departureUnix: number;
  /** Touchdown, Unix seconds. */
  landingUnix: number;
  /** On-block at the destination gate, Unix seconds. */
  arrivalUnix: number;
}

export interface FlightPlanInput {
  origin: Airport;
  destination: Airport;
  /** Off-block time, Unix seconds. */
  departureUnix: number;
  flightNumber?: string;
}

/** Peak strength of the modelled westerly jet stream, kt. */
const JET_STREAM_PEAK_KTS = 70;
/** Latitude of the jet-stream core (both hemispheres), degrees. */
const JET_STREAM_CORE_LAT = 38;
/** Half-width of the jet-stream belt, degrees of latitude. */
const JET_STREAM_WIDTH_LAT = 18;

/** Westerly wind speed (kt, blowing towards the east) at a latitude. */
export function westerlyWindKts(latDeg: number): number {
  const x = (Math.abs(latDeg) - JET_STREAM_CORE_LAT) / JET_STREAM_WIDTH_LAT;
  return JET_STREAM_PEAK_KTS * Math.exp(-x * x);
}

/**
 * Average along-track component of the modelled westerlies for a great
 * circle a → b (positive = tailwind). Eastbound mid-latitude flights get a
 * tailwind, westbound ones a headwind — which is why ZRH → JFK takes longer
 * than JFK → ZRH. A deliberately simple climatological model; see
 * docs/math.md §7.4.
 */
export function averageWindComponentKts(a: LatLng, b: LatLng, samples = 32): number {
  let sum = 0;
  for (let i = 0; i < samples; i++) {
    const f = (i + 0.5) / samples;
    const p = interpolateGreatCircle(a, b, f);
    const track = trackAtFraction(a, b, f);
    if (Number.isNaN(track)) continue;
    // Wind blows towards 090°: component along the track = W · cos(track − 90°) = W · sin(track).
    sum += westerlyWindKts(p.lat) * Math.sin((track * Math.PI) / 180);
  }
  return sum / samples;
}

const SWISS_COUNTRY = "CH";

/**
 * A plausible flight number for a route. Deterministic, so every screen and
 * every reload shows the same number. Flights leaving Switzerland get even
 * numbers, flights towards it odd ones; long-haul gets low numbers.
 */
export function defaultFlightNumber(origin: Airport, destination: Airport, distanceKm: number): string {
  let hash = 0;
  for (const ch of `${origin.iata}-${destination.iata}`) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  const longHaul = distanceKm > 3500;
  let n = longHaul ? 10 + (hash % 180) : 1000 + (hash % 1800);
  const outbound = origin.countryCode === SWISS_COUNTRY;
  if ((n % 2 === 0) !== outbound) n += 1;
  return `${BRAND.airlineDesignator} ${n}`;
}

export function createFlightPlan(input: FlightPlanInput): FlightPlan {
  const { origin, destination, departureUnix } = input;
  if (origin.iata === destination.iata) {
    throw new RangeError("Origin and destination must differ");
  }
  const distanceKm = haversineKm(origin.position, destination.position);
  const aircraft = aircraftForDistance(distanceKm);
  const windComponentKts = averageWindComponentKts(origin.position, destination.position);

  const profile = buildFlightProfile(distanceKm, {
    cruiseAltitudeFt: cruiseAltitudeForDistance(distanceKm),
    aircraft,
    originElevationFt: origin.elevationFt,
    destinationElevationFt: destination.elevationFt,
    windComponentKts,
  });

  const timelineStartUnix = departureUnix - profile.offBlockSec;
  return {
    flightNumber: input.flightNumber?.trim() || defaultFlightNumber(origin, destination, distanceKm),
    origin,
    destination,
    aircraft,
    distanceKm,
    initialBearingDeg: initialBearing(origin.position, destination.position),
    finalBearingDeg: finalBearing(origin.position, destination.position),
    windComponentKts,
    profile,
    phases: phaseTimelineFromProfile(profile),
    timelineStartUnix,
    departureUnix,
    landingUnix: timelineStartUnix + profile.landingSec,
    arrivalUnix: timelineStartUnix + profile.onBlockSec,
  };
}
