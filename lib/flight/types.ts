export interface LatLng {
  lat: number;
  lng: number;
}

/** Display languages of the cabin product (Switzerland: DE / FR / IT, plus EN). */
export type Lang = "de" | "fr" | "it" | "en";

/** A name in several display languages. Missing entries fall back to the default name. */
export type LocalizedName = Partial<Record<Lang, string>>;

export interface Airport {
  iata: string;
  icao: string;
  name: string;
  /** City name in English (used as fallback). */
  city: string;
  /** City name per display language, e.g. Genf / Genève / Ginevra / Geneva. */
  cityNames?: LocalizedName;
  /** Country name in English. */
  country: string;
  /** ISO 3166-1 alpha-2 country code. */
  countryCode: string;
  position: LatLng;
  elevationFt: number;
  /** IANA time zone, e.g. "Europe/Zurich". */
  timezone: string;
}

export type FlightPhase =
  | "AT_GATE"
  | "TAXI_OUT"
  | "TAKEOFF"
  | "CLIMB"
  | "CRUISE"
  | "DESCENT"
  | "APPROACH"
  | "LANDING"
  | "TAXI_IN";

/** Lifecycle of the simulation itself (not of the aircraft). */
export type SimStatus = "idle" | "running" | "paused" | "arrived";

export interface FlightState {
  origin: Airport | null;
  destination: Airport | null;
  currentPosition: LatLng | null;
  altitudeFt: number;
  groundSpeedKts: number;
  phase: FlightPhase;
  /** Route progress by distance flown, 0–100. */
  progressPct: number;
  /** Estimated arrival at the gate (on-block), Unix seconds. */
  etaUnix: number | null;
  /** Off-block (pushback) time, Unix seconds. */
  departedAtUnix: number | null;
  /** Multiplier, e.g. 1 = real-time, 60 = 60x. */
  simSpeed: number;

  // ── Extended state (computed by the engine every tick) ──────────────────────
  status: SimStatus;
  flightNumber: string | null;
  aircraftType: string | null;
  /** Simulated "now", Unix seconds. Drives clocks and the day/night terminator. */
  simTimeUnix: number | null;
  /** Seconds since the start of the timeline (boarding). */
  elapsedSec: number;
  /** Total timeline length (boarding → on-block at destination), seconds. */
  totalSec: number;
  /** True track over ground, degrees [0, 360). */
  headingDeg: number;
  verticalSpeedFpm: number;
  trueAirspeedKts: number;
  mach: number;
  /** Static air temperature from the ISA model, °C. */
  outsideAirTempC: number;
  /** Along-track wind component, knots (positive = tailwind). */
  windComponentKts: number;
  totalDistanceKm: number;
  distanceFlownKm: number;
  distanceRemainingKm: number;
  /** Touchdown time, Unix seconds. */
  landingUnix: number | null;
  /** Seconds until touchdown (0 once landed). */
  timeToLandingSec: number;
}
