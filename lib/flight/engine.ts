import type { Airport } from "./types";
import { createFlightPlan, type FlightPlan } from "./plan";
import { computeFlightState } from "./simulate";
import { clockElapsed } from "./clock";
import {
  pauseSession,
  resumeSession,
  seekSession,
  setSessionSpeed,
  startSession,
  type SimSession,
  type StartOptions,
} from "./session";
import { createBrowserTransport, type SessionTransport } from "./sync";
import { useFlightStore } from "@/lib/stores/flight-store";

export interface FlightEngine {
  /** Initializes and starts a simulated flight between two airports. */
  start(origin: Airport, destination: Airport, options?: StartOptions): void;

  /** Pauses the simulation (sim clock stops). */
  pause(): void;

  /** Resumes a paused simulation. */
  resume(): void;

  /** Sets the simulation speed multiplier (1 = real-time, 60 = 60x). */
  setSpeed(multiplier: number): void;

  /** Jumps to a point of the timeline (seconds since boarding started). */
  seek(elapsedSec: number): void;

  /** Ends the flight and returns every screen to the idle state. */
  reset(): void;

  /** Advances the simulation to "now"; updates the Zustand store. */
  tick(): void;

  /** Starts the tick loop and cross-tab sync. Returns a cleanup function. */
  mount(): () => void;

  getSession(): SimSession | null;
}

interface FrameScheduler {
  request(callback: () => void): number;
  cancel(handle: number): void;
}

/** requestAnimationFrame in the browser; a 60 Hz timer elsewhere (tests, workers). */
function defaultScheduler(): FrameScheduler {
  if (typeof requestAnimationFrame === "function") {
    return { request: (cb) => requestAnimationFrame(cb), cancel: (h) => cancelAnimationFrame(h) };
  }
  return {
    request: (cb) => setTimeout(cb, 16) as unknown as number,
    cancel: (h) => clearTimeout(h),
  };
}

/**
 * Factory that wires the engine to the flight store.
 *
 * The engine is the only code that writes the store. It owns the shared
 * session (see session.ts), rebuilds the immutable flight plan whenever the
 * flight changes, and on every animation frame evaluates the pure function
 * `computeFlightState(plan, elapsed)` for the current wall-clock time.
 */
export function createFlightEngine(
  transport: SessionTransport | null = null,
  scheduler: FrameScheduler = defaultScheduler(),
): FlightEngine {
  const store = useFlightStore;
  let session: SimSession | null = null;
  let plan: FlightPlan | null = null;
  let planKey = "";
  let lastElapsed = Number.NaN;
  let mountCount = 0;
  let frame = 0;
  let unsubscribe: (() => void) | null = null;

  const maxSec = (): number => plan?.profile.totalSec ?? Infinity;

  function rebuildPlan(next: SimSession | null): void {
    const key = next
      ? [next.id, next.origin.iata, next.destination.iata, next.departureUnix, next.flightNumber ?? ""].join("|")
      : "";
    if (key === planKey) return;
    planKey = key;
    plan = null;
    if (next) {
      try {
        plan = createFlightPlan({
          origin: next.origin,
          destination: next.destination,
          departureUnix: next.departureUnix,
          flightNumber: next.flightNumber,
        });
      } catch (error) {
        console.warn("Ignoring invalid simulation session", error);
        plan = null;
      }
    }
    if (plan) store.getState().setFlightState({ plan });
    else store.getState().reset();
  }

  function apply(next: SimSession | null, publish: boolean): void {
    session = next;
    rebuildPlan(next);
    if (!plan) session = null;
    if (publish) transport?.publish(session);
    lastElapsed = Number.NaN;
    tick();
  }

  function command(update: (current: SimSession, now: number) => SimSession): void {
    if (!session) return;
    apply(update(session, Date.now()), true);
  }

  function tick(): void {
    if (!session || !plan) return;
    const elapsed = clockElapsed(session.clock, Date.now(), plan.profile.totalSec);
    if (elapsed === lastElapsed) return;
    lastElapsed = elapsed;
    store.getState().setFlightState(
      computeFlightState(plan, elapsed, session.clock.speed, session.clock.running),
    );
  }

  function loop(): void {
    tick();
    frame = scheduler.request(loop);
  }

  return {
    start(origin, destination, options) {
      apply(startSession(origin, destination, Date.now(), options), true);
    },
    pause() {
      command((s, now) => pauseSession(s, now, maxSec()));
    },
    resume() {
      command((s, now) => resumeSession(s, now));
    },
    setSpeed(multiplier) {
      command((s, now) => setSessionSpeed(s, multiplier, now, maxSec()));
    },
    seek(elapsedSec) {
      command((s, now) => seekSession(s, elapsedSec, now, maxSec()));
    },
    reset() {
      apply(null, true);
    },
    tick,
    getSession: () => session,

    mount() {
      mountCount += 1;
      if (mountCount === 1) {
        if (transport) {
          apply(transport.load(), false);
          unsubscribe = transport.subscribe((incoming) => {
            if (incoming && session && incoming.updatedAtMs < session.updatedAtMs) return;
            apply(incoming, false);
          });
        }
        frame = scheduler.request(loop);
      }
      return () => {
        mountCount -= 1;
        if (mountCount === 0) {
          scheduler.cancel(frame);
          unsubscribe?.();
          unsubscribe = null;
        }
      };
    },
  };
}

let browserEngine: FlightEngine | null = null;

/** The engine of this browser tab (client-only singleton, synced with other tabs). */
export function getFlightEngine(): FlightEngine {
  if (typeof window === "undefined") {
    throw new Error("The flight engine runs in the browser only");
  }
  browserEngine ??= createFlightEngine(createBrowserTransport());
  return browserEngine;
}
