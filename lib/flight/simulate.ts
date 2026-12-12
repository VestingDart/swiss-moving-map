import type { FlightState, SimStatus } from "./types";
import type { FlightPlan } from "./plan";
import { sampleProfile } from "./performance";
import { interpolateGreatCircle, trackAtFraction } from "./route";
import { isaTemperatureC, machFromTas } from "./atmosphere";

/** The flight state when no flight is loaded. */
export const IDLE_FLIGHT_STATE: FlightState = {
  origin: null,
  destination: null,
  currentPosition: null,
  altitudeFt: 0,
  groundSpeedKts: 0,
  phase: "AT_GATE",
  progressPct: 0,
  etaUnix: null,
  departedAtUnix: null,
  simSpeed: 60,
  status: "idle",
  flightNumber: null,
  aircraftType: null,
  simTimeUnix: null,
  elapsedSec: 0,
  totalSec: 0,
  headingDeg: 0,
  verticalSpeedFpm: 0,
  trueAirspeedKts: 0,
  mach: 0,
  outsideAirTempC: 15,
  windComponentKts: 0,
  totalDistanceKm: 0,
  distanceFlownKm: 0,
  distanceRemainingKm: 0,
  landingUnix: null,
  timeToLandingSec: 0,
};

/**
 * The complete flight state at `elapsedSec` into the timeline of `plan`.
 * Pure and deterministic: same inputs, same state — on every screen.
 */
export function computeFlightState(
  plan: FlightPlan,
  elapsedSec: number,
  simSpeed: number,
  running: boolean,
): FlightState {
  const { profile, origin, destination } = plan;
  const t = Math.min(Math.max(elapsedSec, 0), profile.totalSec);
  const sample = sampleProfile(profile, t);

  const fraction = plan.distanceKm > 0 ? sample.distanceKm / plan.distanceKm : 0;
  const position = interpolateGreatCircle(origin.position, destination.position, fraction);
  const track = trackAtFraction(origin.position, destination.position, fraction);
  const arrived = t >= profile.totalSec;

  let status: SimStatus = running ? "running" : "paused";
  if (arrived) status = "arrived";

  return {
    origin,
    destination,
    currentPosition: position,
    altitudeFt: sample.altitudeFt,
    groundSpeedKts: sample.groundSpeedKts,
    phase: sample.phase,
    progressPct: fraction * 100,
    etaUnix: plan.arrivalUnix,
    departedAtUnix: plan.departureUnix,
    simSpeed,
    status,
    flightNumber: plan.flightNumber,
    aircraftType: plan.aircraft.type,
    simTimeUnix: plan.timelineStartUnix + t,
    elapsedSec: t,
    totalSec: profile.totalSec,
    headingDeg: Number.isNaN(track) ? plan.initialBearingDeg : track,
    verticalSpeedFpm: sample.verticalSpeedFpm,
    trueAirspeedKts: sample.trueAirspeedKts,
    mach: sample.onGround ? 0 : machFromTas(sample.trueAirspeedKts, sample.altitudeFt),
    outsideAirTempC: isaTemperatureC(sample.altitudeFt),
    windComponentKts: sample.windKts,
    totalDistanceKm: plan.distanceKm,
    distanceFlownKm: sample.distanceKm,
    distanceRemainingKm: Math.max(0, plan.distanceKm - sample.distanceKm),
    landingUnix: plan.landingUnix,
    timeToLandingSec: Math.max(0, profile.landingSec - t),
  };
}
