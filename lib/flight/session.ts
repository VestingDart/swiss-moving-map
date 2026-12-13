// The shared simulation session: the few values every screen needs to
// compute the same flight state (see clock.ts for why this works).
//
//   session = what flight (airports, departure, flight number) + SimClock
//
// The engine persists it in localStorage and broadcasts it to other tabs, so
// the cabin display, crew panel and cockpit companion can run in separate
// windows and stay in lock-step.

import type { Airport } from "./types";
import {
  clockPause,
  clockResume,
  clockSeek,
  clockSetSpeed,
  createClock,
  type SimClock,
} from "./clock";

export const SESSION_VERSION = 1;

export interface SimSession {
  v: typeof SESSION_VERSION;
  /** Unique per started flight; screens rebuild the plan when it changes. */
  id: string;
  origin: Airport;
  destination: Airport;
  /** Off-block time, simulated Unix seconds. */
  departureUnix: number;
  flightNumber?: string;
  clock: SimClock;
  /** Wall-clock time of the last change, ms. Last writer wins. */
  updatedAtMs: number;
}

export interface StartOptions {
  departureUnix?: number;
  flightNumber?: string;
  speed?: number;
  /** Start somewhere inside the timeline instead of at boarding. */
  elapsedSec?: number;
  running?: boolean;
}

/** Boarding time before off-block; keeps the simulated clock ≈ real time at the start. */
const DEFAULT_BOARDING_LEAD_SEC = 6 * 60;

export function newSessionId(): string {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
}

export function startSession(
  origin: Airport,
  destination: Airport,
  wallMs: number,
  options: StartOptions = {},
): SimSession {
  const departureUnix =
    options.departureUnix ?? Math.round(wallMs / 60000) * 60 + DEFAULT_BOARDING_LEAD_SEC;
  return {
    v: SESSION_VERSION,
    id: newSessionId(),
    origin,
    destination,
    departureUnix,
    flightNumber: options.flightNumber,
    clock: createClock(wallMs, options.speed ?? 60, options.elapsedSec ?? 0, options.running ?? true),
    updatedAtMs: wallMs,
  };
}

const withClock = (session: SimSession, clock: SimClock, wallMs: number): SimSession =>
  clock === session.clock ? session : { ...session, clock, updatedAtMs: wallMs };

export const pauseSession = (s: SimSession, wallMs: number, maxSec: number): SimSession =>
  withClock(s, clockPause(s.clock, wallMs, maxSec), wallMs);

export const resumeSession = (s: SimSession, wallMs: number): SimSession =>
  withClock(s, clockResume(s.clock, wallMs), wallMs);

export const setSessionSpeed = (s: SimSession, speed: number, wallMs: number, maxSec: number): SimSession =>
  withClock(s, clockSetSpeed(s.clock, speed, wallMs, maxSec), wallMs);

export const seekSession = (s: SimSession, elapsedSec: number, wallMs: number, maxSec: number): SimSession =>
  withClock(s, clockSeek(s.clock, elapsedSec, wallMs, maxSec), wallMs);

const isObject = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null;
const isNum = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);
const isStr = (x: unknown): x is string => typeof x === "string";

function isAirport(x: unknown): x is Airport {
  if (!isObject(x) || !isObject(x.position)) return false;
  return (
    isStr(x.iata) &&
    isStr(x.name) &&
    isStr(x.city) &&
    isStr(x.timezone) &&
    isNum(x.elevationFt) &&
    isNum(x.position.lat) &&
    isNum(x.position.lng)
  );
}

function isClock(x: unknown): x is SimClock {
  return (
    isObject(x) &&
    isNum(x.anchorElapsedSec) &&
    isNum(x.anchorWallMs) &&
    isNum(x.speed) &&
    typeof x.running === "boolean"
  );
}

/** Validates untrusted data (localStorage, other tabs) as a session. */
export function parseSession(x: unknown): SimSession | null {
  if (!isObject(x) || x.v !== SESSION_VERSION) return null;
  if (!isStr(x.id) || !isNum(x.departureUnix) || !isNum(x.updatedAtMs)) return null;
  if (!isAirport(x.origin) || !isAirport(x.destination) || !isClock(x.clock)) return null;
  if (x.flightNumber !== undefined && !isStr(x.flightNumber)) return null;
  return x as unknown as SimSession;
}
