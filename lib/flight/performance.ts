// Flight profile model: how a simulated flight moves through time.
//
// A flight is a sequence of *legs*. Inside a leg, ground speed and vertical
// speed change linearly with time, so distance and altitude are quadratic in
// time and can be evaluated in closed form at any instant — no numerical
// integration, no drift, and the simulation can jump to any point of the
// timeline (seek) without replaying it. See docs/math.md §7.
//
// The numbers are representative airline values (climb at 250 kt below FL100,
// ~2000 ft/min, idle descent of ~3 NM per 1000 ft, 3° final approach, …).
// Simplified model for visualization — NOT performance data for any real type.

import type { FlightPhase } from "./types";
import { tasFromIas, tasFromMach } from "./atmosphere";

/** Kilometres travelled per second at 1 knot. */
export const KM_PER_SEC_PER_KT = 1.852 / 3600;

export interface AircraftProfile {
  /** Display name of the simulated type. */
  type: string;
  /** ICAO type designator, as filed in flight plans (e.g. "A333"). */
  icaoType: string;
  /** Long-range cruise Mach number. */
  cruiseMach: number;
}

export const AIRCRAFT = {
  A220: { type: "Airbus A220-300", icaoType: "BCS3", cruiseMach: 0.78 },
  A21N: { type: "Airbus A321neo", icaoType: "A21N", cruiseMach: 0.78 },
  A333: { type: "Airbus A330-300", icaoType: "A333", cruiseMach: 0.82 },
  B77W: { type: "Boeing 777-300ER", icaoType: "B77W", cruiseMach: 0.84 },
} as const satisfies Record<string, AircraftProfile>;

/** A plausible aircraft category for a route length (simulation only). */
export function aircraftForDistance(distanceKm: number): AircraftProfile {
  if (distanceKm < 1500) return AIRCRAFT.A220;
  if (distanceKm < 3500) return AIRCRAFT.A21N;
  if (distanceKm < 7000) return AIRCRAFT.A333;
  return AIRCRAFT.B77W;
}

/** Ground-time assumptions, seconds. */
export const GROUND_TIMES = {
  /** Boarding completed → doors closed → pushback. */
  boardingSec: 6 * 60,
  taxiOutSec: 12 * 60,
  taxiInSec: 6 * 60,
} as const;

/** Altitude above which the 250 kt speed limit no longer applies, ft. */
const SPEED_LIMIT_ALTITUDE_FT = 10000;
/** Approach starts this high above the destination, ft (≈ 10 NM final on a 3° glide). */
const APPROACH_HEIGHT_FT = 3000;
/** The initial climb segment ends this high above the runway, ft. */
const INITIAL_CLIMB_HEIGHT_FT = 1500;
/** Lowest cruise altitude above the higher of the two airports, ft. */
const MIN_CRUISE_HEIGHT_FT = 5000;
/** Taxi speed shown while taxiing, kt (the aircraft does not move along the route). */
const TAXI_SPEED_KTS = 14;
/** Altitude at which the modelled jet-stream wind reaches full strength, ft. */
export const JET_STREAM_ALTITUDE_FT = 38000;

/**
 * Wind at an altitude, given the wind at jet-stream level. Jet-stream winds
 * are a high-altitude phenomenon, so the strength scales with
 * (altitude / FL380)², capped at full strength.
 */
export function windAtAltitudeKts(jetStreamWindKts: number, altitudeFt: number): number {
  const f = Math.min(1, Math.max(0, altitudeFt / JET_STREAM_ALTITUDE_FT));
  return jetStreamWindKts * f * f;
}

export interface ProfileOptions {
  /** Requested cruise altitude, ft. Reduced automatically if the route is too short. */
  cruiseAltitudeFt: number;
  aircraft?: AircraftProfile;
  originElevationFt?: number;
  destinationElevationFt?: number;
  /** Along-track wind at jet-stream level (FL380), kt (positive = tailwind). */
  windComponentKts?: number;
}

/** One leg of the profile. Speeds/rates vary linearly inside a leg. */
export interface Leg {
  phase: FlightPhase;
  /** Internal name, e.g. "climb-to-fl100". */
  name: string;
  startSec: number;
  durationSec: number;
  /** Distance along the route at the start of the leg, km. */
  startKm: number;
  distanceKm: number;
  startAltFt: number;
  endAltFt: number;
  /** Vertical speed at start/end, ft/min (shape of the altitude curve). */
  startVsFpm: number;
  endVsFpm: number;
  /** Ground speed at start/end, kt. */
  startGsKts: number;
  endGsKts: number;
  /** Along-track wind at start/end, kt (TAS = GS − wind). */
  startWindKts: number;
  endWindKts: number;
  onGround: boolean;
  /** Taxi legs show a taxi speed but do not advance along the route. */
  taxi: boolean;
}

export interface FlightProfile {
  legs: Leg[];
  distanceKm: number;
  aircraft: AircraftProfile;
  /** Effective cruise altitude (may be below the requested one on short routes). */
  cruiseAltitudeFt: number;
  cruiseTasKts: number;
  cruiseGsKts: number;
  /** Along-track wind at jet-stream level used for this profile, kt. */
  windComponentKts: number;
  /** Along-track wind at the effective cruise altitude, kt. */
  cruiseWindKts: number;
  /** True if even the minimum cruise altitude did not fit and legs were compressed. */
  compressed: boolean;
  /** Timeline length: boarding → on-block at the destination, s. */
  totalSec: number;
  offBlockSec: number;
  takeoffSec: number;
  topOfClimbSec: number;
  topOfClimbKm: number;
  topOfDescentSec: number;
  topOfDescentKm: number;
  /** Touchdown. */
  landingSec: number;
  onBlockSec: number;
}

/** Cruise true airspeed: the aircraft's cruise Mach, capped at 300 kt IAS at low levels. */
export function cruiseTasKts(altitudeFt: number, aircraft: AircraftProfile): number {
  return Math.min(tasFromMach(aircraft.cruiseMach, altitudeFt), tasFromIas(300, altitudeFt));
}

type LegSpec = Omit<Leg, "startSec" | "startKm">;

interface AirborneSpecs {
  climb: LegSpec[];
  descent: LegSpec[];
  cruiseTas: number;
}

/** Duration (s) of a leg that changes altitude with linearly varying vertical speed. */
function verticalLegDurationSec(deltaAltFt: number, vs0: number, vs1: number): number {
  const avg = (vs0 + vs1) / 2;
  return avg === 0 ? 0 : (deltaAltFt / avg) * 60;
}

/** Distance (km) covered in `durationSec` while ground speed changes linearly gs0 → gs1. */
function legDistanceKm(gs0: number, gs1: number, durationSec: number): number {
  return ((gs0 + gs1) / 2) * durationSec * KM_PER_SEC_PER_KT;
}

function buildAirborneSpecs(
  cruiseAlt: number,
  aircraft: AircraftProfile,
  originElev: number,
  destElev: number,
  wind: number,
): AirborneSpecs {
  const cruiseTas = cruiseTasKts(cruiseAlt, aircraft);
  const windAt = (alt: number): number => windAtAltitudeKts(wind, alt);
  const tas250AtLimit = tasFromIas(250, SPEED_LIMIT_ALTITUDE_FT);

  const vertical = (
    phase: FlightPhase,
    name: string,
    a0: number,
    a1: number,
    vs0: number,
    vs1: number,
    tas0: number,
    tas1: number,
  ): LegSpec => {
    const durationSec = verticalLegDurationSec(a1 - a0, vs0, vs1);
    const gs0 = tas0 + windAt(a0);
    const gs1 = tas1 + windAt(a1);
    return {
      phase,
      name,
      durationSec,
      distanceKm: legDistanceKm(gs0, gs1, durationSec),
      startAltFt: a0,
      endAltFt: a1,
      startVsFpm: vs0,
      endVsFpm: vs1,
      startGsKts: gs0,
      endGsKts: gs1,
      startWindKts: windAt(a0),
      endWindKts: windAt(a1),
      onGround: false,
      taxi: false,
    };
  };

  const ground = (
    phase: FlightPhase,
    name: string,
    alt: number,
    distanceKm: number,
    gs0: number,
    gs1: number,
  ): LegSpec => ({
    phase,
    name,
    durationSec: (2 * distanceKm) / ((gs0 + gs1) * KM_PER_SEC_PER_KT),
    distanceKm,
    startAltFt: alt,
    endAltFt: alt,
    startVsFpm: 0,
    endVsFpm: 0,
    startGsKts: gs0,
    endGsKts: gs1,
    startWindKts: 0,
    endWindKts: 0,
    onGround: true,
    taxi: false,
  });

  // ── Departure ──────────────────────────────────────────────────────────────
  const climb: LegSpec[] = [];
  climb.push(ground("TAKEOFF", "takeoff-roll", originElev, 1.8, 0, 150));
  const initialTop = originElev + INITIAL_CLIMB_HEIGHT_FT;
  climb.push(vertical("TAKEOFF", "initial-climb", originElev, initialTop, 2000, 3000, 150, 175));

  const limitAlt = Math.max(SPEED_LIMIT_ALTITUDE_FT, initialTop + 2000);
  if (cruiseAlt <= limitAlt) {
    climb.push(
      vertical("CLIMB", "climb-to-cruise", initialTop, cruiseAlt, 3000, 600, 175, cruiseTas),
    );
  } else {
    const tasAtLimit = Math.min(tas250AtLimit, cruiseTas);
    climb.push(vertical("CLIMB", "climb-to-fl100", initialTop, limitAlt, 3000, 2200, 175, tasAtLimit));
    climb.push(vertical("CLIMB", "climb-to-cruise", limitAlt, cruiseAlt, 2200, 500, tasAtLimit, cruiseTas));
  }

  // ── Arrival ────────────────────────────────────────────────────────────────
  const descent: LegSpec[] = [];
  const approachTop = destElev + APPROACH_HEIGHT_FT;
  const arrivalLimitAlt = Math.max(SPEED_LIMIT_ALTITUDE_FT, approachTop + 2000);
  const approachTas = tasFromIas(210, approachTop);
  if (cruiseAlt <= arrivalLimitAlt) {
    descent.push(
      vertical("DESCENT", "descent-to-approach", cruiseAlt, approachTop, -1200, -1000, cruiseTas, approachTas),
    );
  } else {
    const tasAtLimit = Math.min(tas250AtLimit, cruiseTas);
    descent.push(
      vertical("DESCENT", "descent-to-fl100", cruiseAlt, arrivalLimitAlt, -1500, -2500, cruiseTas, tasAtLimit),
    );
    descent.push(
      vertical("DESCENT", "descent-to-approach", arrivalLimitAlt, approachTop, -1800, -1000, tasAtLimit, approachTas),
    );
  }
  descent.push(vertical("APPROACH", "final-approach", approachTop, destElev + 50, -1000, -750, approachTas, 145));
  descent.push(vertical("LANDING", "flare", destElev + 50, destElev, -600, -100, 145, 135));
  descent.push(ground("LANDING", "rollout", destElev, 1.6, 135, 20));

  return { climb, descent, cruiseTas };
}

function sumKm(specs: LegSpec[]): number {
  return specs.reduce((acc, s) => acc + s.distanceKm, 0);
}

/** Scales a leg in time and distance by `k` (speeds stay, vertical speeds scale by 1/k). */
function compressSpec(spec: LegSpec, k: number): LegSpec {
  return {
    ...spec,
    durationSec: spec.durationSec * k,
    distanceKm: spec.distanceKm * k,
    startVsFpm: spec.startVsFpm / k,
    endVsFpm: spec.endVsFpm / k,
  };
}

/**
 * Builds the complete timeline of a flight over a great-circle distance:
 * boarding, taxi, takeoff, climb, cruise, descent, approach, landing, taxi.
 *
 * Short routes get a lower cruise altitude (in 1000 ft steps) until climb and
 * descent fit with some cruise left over; extremely short ones are compressed.
 */
export function buildFlightProfile(distanceKm: number, options: ProfileOptions): FlightProfile {
  if (!(distanceKm > 0)) {
    throw new RangeError(`Route distance must be positive, got ${distanceKm}`);
  }
  const aircraft = options.aircraft ?? aircraftForDistance(distanceKm);
  const originElev = options.originElevationFt ?? 0;
  const destElev = options.destinationElevationFt ?? 0;
  const wind = options.windComponentKts ?? 0;

  const minCruiseKm = Math.max(10, 0.04 * distanceKm);
  const floorAlt =
    Math.ceil((Math.max(originElev, destElev) + MIN_CRUISE_HEIGHT_FT) / 1000) * 1000;

  let cruiseAlt = Math.max(options.cruiseAltitudeFt, floorAlt);
  let specs = buildAirborneSpecs(cruiseAlt, aircraft, originElev, destElev, wind);
  while (
    distanceKm - sumKm(specs.climb) - sumKm(specs.descent) < minCruiseKm &&
    cruiseAlt - 1000 >= floorAlt
  ) {
    cruiseAlt -= 1000;
    specs = buildAirborneSpecs(cruiseAlt, aircraft, originElev, destElev, wind);
  }

  let cruiseKm = distanceKm - sumKm(specs.climb) - sumKm(specs.descent);
  let compressed = false;
  if (cruiseKm < 0) {
    // Not even the lowest sensible altitude fits: shrink every airborne leg.
    const k = distanceKm / (sumKm(specs.climb) + sumKm(specs.descent));
    specs = {
      ...specs,
      climb: specs.climb.map((s) => compressSpec(s, k)),
      descent: specs.descent.map((s) => compressSpec(s, k)),
    };
    cruiseKm = 0;
    compressed = true;
  }

  const cruiseWind = windAtAltitudeKts(wind, cruiseAlt);
  const cruiseGs = specs.cruiseTas + cruiseWind;
  const cruise: LegSpec = {
    phase: "CRUISE",
    name: "cruise",
    durationSec: cruiseKm / (cruiseGs * KM_PER_SEC_PER_KT),
    distanceKm: cruiseKm,
    startAltFt: cruiseAlt,
    endAltFt: cruiseAlt,
    startVsFpm: 0,
    endVsFpm: 0,
    startGsKts: cruiseGs,
    endGsKts: cruiseGs,
    startWindKts: cruiseWind,
    endWindKts: cruiseWind,
    onGround: false,
    taxi: false,
  };

  const groundIdle = (phase: FlightPhase, name: string, alt: number, durationSec: number, taxi: boolean): LegSpec => ({
    phase,
    name,
    durationSec,
    distanceKm: 0,
    startAltFt: alt,
    endAltFt: alt,
    startVsFpm: 0,
    endVsFpm: 0,
    startGsKts: taxi ? TAXI_SPEED_KTS : 0,
    endGsKts: taxi ? TAXI_SPEED_KTS : 0,
    startWindKts: 0,
    endWindKts: 0,
    onGround: true,
    taxi,
  });

  const sequence: LegSpec[] = [
    groundIdle("AT_GATE", "boarding", originElev, GROUND_TIMES.boardingSec, false),
    groundIdle("TAXI_OUT", "taxi-out", originElev, GROUND_TIMES.taxiOutSec, true),
    ...specs.climb,
    ...(cruise.distanceKm > 0 ? [cruise] : []),
    ...specs.descent,
    groundIdle("TAXI_IN", "taxi-in", destElev, GROUND_TIMES.taxiInSec, true),
  ];

  const legs: Leg[] = [];
  let t = 0;
  let km = 0;
  for (const spec of sequence) {
    legs.push({ ...spec, startSec: t, startKm: km });
    t += spec.durationSec;
    km += spec.distanceKm;
  }
  // Floating-point sums can leave the last airborne leg a hair short of the
  // destination; pin the end of the route exactly.
  for (const leg of legs) {
    if (leg.startKm + leg.distanceKm > distanceKm) leg.distanceKm = Math.max(0, distanceKm - leg.startKm);
  }

  const find = (name: string): Leg | undefined => legs.find((l) => l.name === name);
  const takeoffRoll = find("takeoff-roll")!;
  const flare = find("flare")!;
  const taxiIn = find("taxi-in")!;
  const cruiseLeg = find("cruise");
  const lastClimb = legs.filter((l) => l.phase === "CLIMB").at(-1) ?? takeoffRoll;
  const firstDescent = legs.find((l) => l.phase === "DESCENT") ?? flare;

  return {
    legs,
    distanceKm,
    aircraft,
    cruiseAltitudeFt: cruiseAlt,
    cruiseTasKts: specs.cruiseTas,
    cruiseGsKts: cruiseGs,
    windComponentKts: wind,
    cruiseWindKts: cruiseWind,
    compressed,
    totalSec: t,
    offBlockSec: GROUND_TIMES.boardingSec,
    takeoffSec: takeoffRoll.startSec,
    topOfClimbSec: cruiseLeg ? cruiseLeg.startSec : lastClimb.startSec + lastClimb.durationSec,
    topOfClimbKm: cruiseLeg ? cruiseLeg.startKm : lastClimb.startKm + lastClimb.distanceKm,
    topOfDescentSec: firstDescent.startSec,
    topOfDescentKm: firstDescent.startKm,
    landingSec: flare.startSec + flare.durationSec,
    onBlockSec: taxiIn.startSec + taxiIn.durationSec,
  };
}

/** Instantaneous kinematic state of the aircraft at a point in the timeline. */
export interface ProfileSample {
  legIndex: number;
  phase: FlightPhase;
  distanceKm: number;
  altitudeFt: number;
  groundSpeedKts: number;
  trueAirspeedKts: number;
  verticalSpeedFpm: number;
  windKts: number;
  onGround: boolean;
}

/** Fraction of a leg's distance covered at normalized time u, with linearly changing speed. */
function quadraticProgress(v0: number, v1: number, u: number): number {
  const avg = (v0 + v1) / 2;
  if (avg === 0) return u;
  return (v0 * u + ((v1 - v0) * u * u) / 2) / avg;
}

/**
 * Evaluates the profile at `elapsedSec` seconds after the start of the
 * timeline. Times outside the timeline are clamped (before start = at the
 * gate, after the end = parked at the destination gate).
 */
export function sampleProfile(profile: FlightProfile, elapsedSec: number): ProfileSample {
  const { legs } = profile;
  const t = Math.min(Math.max(elapsedSec, 0), profile.totalSec);

  let index = legs.length - 1;
  for (let i = 0; i < legs.length; i++) {
    if (t < legs[i].startSec + legs[i].durationSec) {
      index = i;
      break;
    }
  }
  const leg = legs[index];
  const tau = t - leg.startSec;
  const u = leg.durationSec > 0 ? Math.min(1, Math.max(0, tau / leg.durationSec)) : 1;

  if (t >= profile.totalSec) {
    // Parked at the destination gate.
    return {
      legIndex: legs.length - 1,
      phase: "AT_GATE",
      distanceKm: profile.distanceKm,
      altitudeFt: leg.endAltFt,
      groundSpeedKts: 0,
      trueAirspeedKts: 0,
      verticalSpeedFpm: 0,
      windKts: 0,
      onGround: true,
    };
  }

  let groundSpeed = leg.startGsKts + (leg.endGsKts - leg.startGsKts) * u;
  if (leg.taxi) {
    // A gentle, deterministic stop-and-go while taxiing.
    groundSpeed = Math.max(0, leg.startGsKts + 5 * Math.sin(tau / 23) + 3 * Math.sin(tau / 7.3));
  }

  const distanceKm = leg.taxi
    ? leg.startKm
    : leg.startKm + leg.distanceKm * quadraticProgress(leg.startGsKts, leg.endGsKts, u);

  const deltaAlt = leg.endAltFt - leg.startAltFt;
  const altitudeFt =
    deltaAlt === 0
      ? leg.startAltFt
      : leg.startAltFt + deltaAlt * quadraticProgress(leg.startVsFpm, leg.endVsFpm, u);

  const avgVs = (leg.startVsFpm + leg.endVsFpm) / 2;
  const verticalSpeedFpm =
    deltaAlt === 0 || avgVs === 0 || leg.durationSec === 0
      ? 0
      : (deltaAlt / (leg.durationSec / 60)) * ((leg.startVsFpm + (leg.endVsFpm - leg.startVsFpm) * u) / avgVs);

  const windKts = leg.onGround ? 0 : leg.startWindKts + (leg.endWindKts - leg.startWindKts) * u;

  return {
    legIndex: index,
    phase: leg.phase,
    distanceKm: Math.min(distanceKm, profile.distanceKm),
    altitudeFt,
    groundSpeedKts: groundSpeed,
    trueAirspeedKts: leg.onGround ? groundSpeed : groundSpeed - windKts,
    verticalSpeedFpm,
    windKts,
    onGround: leg.onGround,
  };
}
