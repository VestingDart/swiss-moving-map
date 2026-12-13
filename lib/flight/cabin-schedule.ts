// Cabin schedule for the crew panel: when the seat-belt sign is on, when
// there is time for service and crew rest, and when the routine checks and
// announcements are due.
//
// Everything is derived from the flight plan, so every crew panel shows the
// same schedule and seeking the simulation never changes it. The rules are
// plausible airline practice for a demonstration — not any operator's
// service procedures. See docs/math.md §11.

import type { FlightPlan } from "./plan";
import { sampleProfile } from "./performance";
import { seatbeltSignOn } from "./phases";
import { zonedParts } from "@/lib/time";

export type MealKind = "breakfast" | "lunch" | "dinner" | "light" | "snack";

export type CabinBlockId =
  /** The only service on a short flight. */
  | "service"
  | "main-meal"
  | "duty-free"
  | "drinks-round"
  /** Cabin lights dimmed, passengers resting. */
  | "rest"
  | "pre-landing"
  | "crew-rest-1"
  | "crew-rest-2";

export interface CabinBlock {
  id: CabinBlockId;
  /** "service": what the cabin crew does for passengers; "crew": crew rest. */
  lane: "service" | "crew";
  startSec: number;
  endSec: number;
  /** For meal services: the meal that suits the local time. */
  meal?: MealKind;
}

export type CabinMilestoneId =
  | "doors-armed"
  | "safety-demo"
  | "cabin-secure-takeoff"
  | "takeoff"
  | "belt-off"
  | "descent-pa"
  | "belt-on"
  | "cabin-secure-landing"
  | "landing"
  | "arrival-pa"
  | "doors-disarmed";

export interface CabinMilestone {
  id: CabinMilestoneId;
  kind: "announcement" | "check" | "sign" | "flight";
  atSec: number;
}

export interface Interval {
  startSec: number;
  endSec: number;
}

export interface CabinSchedule {
  /** Periods with the seat-belt sign on, in order. */
  seatbelt: Interval[];
  /** When the sign first goes off in the air, or null if it stays on all flight. */
  beltOffSec: number | null;
  /** When the sign comes back on for the descent, or null if it never went off. */
  beltOnSec: number | null;
  /** Service and crew-rest blocks, in order of their start. */
  blocks: CabinBlock[];
  /** Checks, announcements and sign changes, in order. */
  milestones: CabinMilestone[];
}

const MIN = 60;

/** Service starts this long after the seat-belt sign goes off. */
const SERVICE_DELAY_SEC = 5 * MIN;
/** Carts are stowed this long before the top of descent. */
const SERVICE_CUTOFF_SEC = 5 * MIN;
/** Shorter windows get no service at all. */
const MIN_SERVICE_WINDOW_SEC = 12 * MIN;
/** Windows from here on get the long-haul pattern (two meals, rest, crew rest). */
const LONG_HAUL_WINDOW_SEC = 4 * 3600;

/**
 * The seat-belt sign at a point of the timeline, exactly as the cabin display
 * shows it (10 000 ft above the higher of the two airports).
 */
export function seatbeltAt(plan: FlightPlan, elapsedSec: number): boolean {
  const s = sampleProfile(plan.profile, elapsedSec);
  return seatbeltSignOn(s.phase, s.altitudeFt, Math.max(plan.origin.elevationFt, plan.destination.elevationFt));
}

/**
 * Intervals in [from, to] in which `on` is true. Scans in `stepSec` steps and
 * refines every switch to one second by bisection, so states that last less
 * than a step can be missed — fine for a seat-belt sign.
 */
export function intervalsWhere(on: (t: number) => boolean, from: number, to: number, stepSec = 20): Interval[] {
  const intervals: Interval[] = [];
  let prevT = from;
  let prev = on(from);
  let openAt: number | null = prev ? from : null;
  for (let t = Math.min(from + stepSec, to); prevT < to; t = Math.min(t + stepSec, to)) {
    const value = on(t);
    if (value !== prev) {
      let lo = prevT;
      let hi = t;
      while (hi - lo > 1) {
        const mid = (lo + hi) / 2;
        if (on(mid) === prev) lo = mid;
        else hi = mid;
      }
      if (value) openAt = hi;
      else if (openAt !== null) {
        intervals.push({ startSec: openAt, endSec: hi });
        openAt = null;
      }
    }
    prevT = t;
    prev = value;
  }
  if (openAt !== null) intervals.push({ startSec: openAt, endSec: to });
  return intervals;
}

/** Local hour of day (fractional) at an instant in a time zone. */
function localHour(unixSec: number, timeZone: string): number {
  const p = zonedParts(unixSec, timeZone);
  return p.hour + p.minute / 60;
}

/** The main meal that suits a local time of day. */
export function mealForHour(hour: number): MealKind {
  if (hour >= 4 && hour < 10.5) return "breakfast";
  if (hour >= 10.5 && hour < 15.5) return "lunch";
  if (hour >= 17.5) return "dinner";
  return "light";
}

function serviceBlocks(plan: FlightPlan, start: number, end: number): CabinBlock[] {
  const window = end - start;
  if (window < MIN_SERVICE_WINDOW_SEC) return [];
  const at = (elapsedSec: number) => plan.timelineStartUnix + elapsedSec;
  const originMeal = (t: number) => mealForHour(localHour(at(t), plan.origin.timezone));

  if (window < 70 * MIN) {
    return [{ id: "service", lane: "service", startSec: start, endSec: start + Math.min(window, 45 * MIN), meal: "snack" }];
  }

  if (window < LONG_HAUL_WINDOW_SEC) {
    const mealEnd = start + Math.min(75 * MIN, 0.55 * window);
    const blocks: CabinBlock[] = [
      { id: "main-meal", lane: "service", startSec: start, endSec: mealEnd, meal: originMeal(start) },
    ];
    if (window >= 2 * 3600) {
      blocks.push({ id: "duty-free", lane: "service", startSec: mealEnd + 5 * MIN, endSec: mealEnd + 20 * MIN });
    }
    if (window >= 2.5 * 3600) {
      blocks.push({ id: "drinks-round", lane: "service", startSec: end - 25 * MIN, endSec: end });
    }
    return blocks;
  }

  // Long haul: main meal, duty-free, a rest period with crew rest in two
  // shifts, a wake-up and a second meal before the descent.
  const mealEnd = start + 105 * MIN;
  const dutyFreeEnd = mealEnd + 30 * MIN;
  const preLandingStart = end - 60 * MIN;
  const destinationHour = localHour(at(preLandingStart), plan.destination.timezone);
  const blocks: CabinBlock[] = [
    { id: "main-meal", lane: "service", startSec: start, endSec: mealEnd, meal: originMeal(start) },
    { id: "duty-free", lane: "service", startSec: mealEnd + 5 * MIN, endSec: dutyFreeEnd },
  ];
  const restStart = dutyFreeEnd + 10 * MIN;
  const restEnd = preLandingStart - 20 * MIN;
  if (restEnd - restStart >= 60 * MIN) {
    blocks.push({ id: "rest", lane: "service", startSec: restStart, endSec: restEnd });
    if (restEnd - restStart >= 2 * 3600) {
      const mid = (restStart + restEnd) / 2;
      blocks.push(
        { id: "crew-rest-1", lane: "crew", startSec: restStart, endSec: mid },
        { id: "crew-rest-2", lane: "crew", startSec: mid, endSec: restEnd },
      );
    }
  }
  blocks.push({
    id: "pre-landing",
    lane: "service",
    startSec: preLandingStart,
    endSec: end,
    meal: destinationHour >= 4 && destinationHour < 10.5 ? "breakfast" : "light",
  });
  return blocks;
}

/** The complete cabin schedule of a flight. Pure and deterministic. */
export function buildCabinSchedule(plan: FlightPlan): CabinSchedule {
  const { profile } = plan;
  const seatbelt = intervalsWhere((t) => seatbeltAt(plan, t), 0, profile.totalSec);

  // The sign goes off once in the air (climbing through 10 000 ft) and comes
  // back on for the descent.
  const airborneOff = seatbelt.find((i) => i.endSec > profile.takeoffSec && i.endSec < profile.landingSec);
  const beltOffSec = airborneOff ? airborneOff.endSec : null;
  const descentOn = beltOffSec === null ? undefined : seatbelt.find((i) => i.startSec > beltOffSec);
  const beltOnSec = descentOn ? descentOn.startSec : null;

  const blocks =
    beltOffSec === null
      ? []
      : serviceBlocks(
          plan,
          beltOffSec + SERVICE_DELAY_SEC,
          Math.min(profile.topOfDescentSec - SERVICE_CUTOFF_SEC, (beltOnSec ?? profile.landingSec) - 10 * MIN),
        );

  const milestones: CabinMilestone[] = [
    { id: "doors-armed", kind: "check", atSec: profile.offBlockSec - 1 * MIN },
    { id: "safety-demo", kind: "announcement", atSec: profile.offBlockSec + 1 * MIN },
    { id: "cabin-secure-takeoff", kind: "check", atSec: profile.takeoffSec - 5 * MIN },
    { id: "takeoff", kind: "flight", atSec: profile.takeoffSec },
    { id: "descent-pa", kind: "announcement", atSec: profile.topOfDescentSec + 1 * MIN },
    {
      id: "cabin-secure-landing",
      kind: "check",
      atSec: Math.min(
        profile.landingSec - 3 * MIN,
        Math.max(profile.topOfDescentSec + 2 * MIN, profile.landingSec - 12 * MIN),
      ),
    },
    { id: "landing", kind: "flight", atSec: profile.landingSec },
    { id: "arrival-pa", kind: "announcement", atSec: profile.landingSec + 1 * MIN },
    { id: "doors-disarmed", kind: "check", atSec: profile.onBlockSec },
  ];
  if (beltOffSec !== null) milestones.push({ id: "belt-off", kind: "sign", atSec: beltOffSec });
  if (beltOnSec !== null) milestones.push({ id: "belt-on", kind: "sign", atSec: beltOnSec });
  milestones.sort((a, b) => a.atSec - b.atSec);

  return { seatbelt, beltOffSec, beltOnSec, blocks: blocks.sort((a, b) => a.startSec - b.startSec), milestones };
}

/** The block of a lane in progress at `elapsedSec`, if any. */
export function activeBlock(schedule: CabinSchedule, elapsedSec: number, lane: CabinBlock["lane"]): CabinBlock | null {
  return schedule.blocks.find((b) => b.lane === lane && b.startSec <= elapsedSec && elapsedSec < b.endSec) ?? null;
}

export type LightingScene = "boarding" | "takeoff" | "cruise" | "dining" | "night" | "wake-up" | "landing" | "arrival";

export interface LightingSegment {
  scene: LightingScene;
  startSec: number;
  endSec: number;
}

/** How long the wake-up lighting ramps up before the pre-landing service. */
const WAKE_UP_SEC = 20 * MIN;

const DINING_BLOCKS: ReadonlySet<CabinBlockId> = new Set(["service", "main-meal", "drinks-round", "pre-landing"]);

/** The cabin lighting scene at a point of the timeline, following the schedule. */
export function lightingSceneAt(plan: FlightPlan, schedule: CabinSchedule, elapsedSec: number): LightingScene {
  const { profile } = plan;
  if (elapsedSec < profile.offBlockSec) return "boarding";
  if (elapsedSec >= profile.landingSec) return "arrival";
  if (elapsedSec >= (schedule.beltOnSec ?? profile.topOfDescentSec)) return "landing";
  if (elapsedSec < (schedule.beltOffSec ?? profile.topOfClimbSec)) return "takeoff";
  const block = activeBlock(schedule, elapsedSec, "service");
  if (block && DINING_BLOCKS.has(block.id)) return "dining";
  if (block?.id === "rest") return "night";
  const preLanding = schedule.blocks.find((b) => b.id === "pre-landing");
  if (preLanding && elapsedSec < preLanding.startSec && elapsedSec >= preLanding.startSec - WAKE_UP_SEC) return "wake-up";
  return "cruise";
}

/** The lighting scenes over the whole timeline, as contiguous segments. */
export function lightingScenes(plan: FlightPlan, schedule: CabinSchedule): LightingSegment[] {
  const { profile } = plan;
  const bounds = new Set<number>([0, profile.offBlockSec, profile.landingSec, profile.totalSec]);
  bounds.add(schedule.beltOffSec ?? profile.topOfClimbSec);
  bounds.add(schedule.beltOnSec ?? profile.topOfDescentSec);
  for (const b of schedule.blocks) {
    bounds.add(b.startSec);
    bounds.add(b.endSec);
    if (b.id === "pre-landing") bounds.add(b.startSec - WAKE_UP_SEC);
  }
  const times = [...bounds].filter((t) => t >= 0 && t <= profile.totalSec).sort((a, b) => a - b);

  const segments: LightingSegment[] = [];
  for (let i = 1; i < times.length; i++) {
    const [start, end] = [times[i - 1], times[i]];
    if (end - start < 1e-6) continue;
    const scene = lightingSceneAt(plan, schedule, (start + end) / 2);
    const last = segments.at(-1);
    if (last && last.scene === scene) last.endSec = end;
    else segments.push({ scene, startSec: start, endSec: end });
  }
  return segments;
}
