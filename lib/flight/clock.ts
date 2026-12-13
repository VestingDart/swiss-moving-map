// Deterministic simulation clock.
//
// The simulation never "steps" state forward. Instead, the elapsed simulated
// time is a pure function of the wall clock:
//
//   elapsed(now) = anchorElapsed + (now − anchorWall) · speed     (if running)
//   elapsed(now) = anchorElapsed                                  (if paused)
//
// Every command (pause, resume, speed change, seek) just moves the anchor.
// Because the clock is a tiny value object, it can be shared between screens
// (cabin, crew, cockpit — in different tabs or windows) and every screen
// computes exactly the same flight state for the same instant. A real aircraft
// would distribute one state from one server; the result is the same.

export interface SimClock {
  /** Simulated seconds since the start of the timeline at the anchor moment. */
  anchorElapsedSec: number;
  /** Wall-clock time of the anchor, ms since the Unix epoch. */
  anchorWallMs: number;
  /** Time-lapse multiplier (1 = real time). */
  speed: number;
  running: boolean;
}

export const MIN_SPEED = 0.1;
export const MAX_SPEED = 3600;

const clampSpeed = (speed: number): number =>
  Number.isFinite(speed) ? Math.min(MAX_SPEED, Math.max(MIN_SPEED, speed)) : 1;

export function createClock(wallMs: number, speed = 60, elapsedSec = 0, running = true): SimClock {
  return { anchorElapsedSec: Math.max(0, elapsedSec), anchorWallMs: wallMs, speed: clampSpeed(speed), running };
}

/** Simulated elapsed seconds at `wallMs`, clamped to [0, maxSec]. */
export function clockElapsed(clock: SimClock, wallMs: number, maxSec = Infinity): number {
  const raw = clock.running
    ? clock.anchorElapsedSec + ((wallMs - clock.anchorWallMs) / 1000) * clock.speed
    : clock.anchorElapsedSec;
  return Math.min(maxSec, Math.max(0, raw));
}

export function clockPause(clock: SimClock, wallMs: number, maxSec = Infinity): SimClock {
  if (!clock.running) return clock;
  return { ...clock, anchorElapsedSec: clockElapsed(clock, wallMs, maxSec), anchorWallMs: wallMs, running: false };
}

export function clockResume(clock: SimClock, wallMs: number): SimClock {
  if (clock.running) return clock;
  return { ...clock, anchorWallMs: wallMs, running: true };
}

export function clockSetSpeed(clock: SimClock, speed: number, wallMs: number, maxSec = Infinity): SimClock {
  return {
    ...clock,
    anchorElapsedSec: clockElapsed(clock, wallMs, maxSec),
    anchorWallMs: wallMs,
    speed: clampSpeed(speed),
  };
}

export function clockSeek(clock: SimClock, elapsedSec: number, wallMs: number, maxSec = Infinity): SimClock {
  return { ...clock, anchorElapsedSec: Math.min(maxSec, Math.max(0, elapsedSec)), anchorWallMs: wallMs };
}
