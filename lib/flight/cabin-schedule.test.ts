import { describe, expect, it } from "vitest";
import { createFlightPlan } from "./plan";
import {
  activeBlock,
  buildCabinSchedule,
  intervalsWhere,
  lightingSceneAt,
  lightingScenes,
  mealForHour,
  seatbeltAt,
} from "./cabin-schedule";
import { BSL, GVA, JFK, LHR, SIN, TLV, ZRH } from "./test/fixtures";

const utc = (iso: string) => Date.parse(iso) / 1000;

describe("intervalsWhere", () => {
  it("finds the on-periods of a step function to the second", () => {
    const on = (t: number) => (t >= 95 && t < 312) || t >= 900;
    const intervals = intervalsWhere(on, 0, 1000, 20);
    expect(intervals).toHaveLength(2);
    // Bisection stops once the switch is pinned to one second.
    expect(Math.abs(intervals[0].startSec - 95)).toBeLessThanOrEqual(1);
    expect(Math.abs(intervals[0].endSec - 312)).toBeLessThanOrEqual(1);
    expect(Math.abs(intervals[1].startSec - 900)).toBeLessThanOrEqual(1);
    expect(intervals[1].endSec).toBe(1000);
  });

  it("returns nothing for a predicate that is never true", () => {
    expect(intervalsWhere(() => false, 0, 500)).toEqual([]);
  });
});

describe("mealForHour", () => {
  it("names the meal after the local time of day", () => {
    expect(mealForHour(7)).toBe("breakfast");
    expect(mealForHour(13.2)).toBe("lunch");
    expect(mealForHour(16)).toBe("light");
    expect(mealForHour(20)).toBe("dinner");
    expect(mealForHour(2)).toBe("light");
  });
});

describe("buildCabinSchedule", () => {
  // Departs Zurich 13:10 local on a winter day.
  const zrhJfk = createFlightPlan({ origin: ZRH, destination: JFK, departureUnix: utc("2026-12-12T12:10:00Z") });
  const schedule = buildCabinSchedule(zrhJfk);
  const p = zrhJfk.profile;

  it("switches the seat-belt sign off in the climb and on again in the descent", () => {
    expect(schedule.beltOffSec).not.toBeNull();
    expect(schedule.beltOnSec).not.toBeNull();
    expect(schedule.beltOffSec!).toBeGreaterThan(p.takeoffSec);
    expect(schedule.beltOffSec!).toBeLessThan(p.topOfClimbSec);
    expect(schedule.beltOnSec!).toBeGreaterThan(p.topOfDescentSec);
    expect(schedule.beltOnSec!).toBeLessThan(p.landingSec);
  });

  it("matches the sign the cabin display shows", () => {
    for (let t = 0; t <= p.totalSec; t += 97) {
      const inside = schedule.seatbelt.some((i) => i.startSec <= t && t < i.endSec);
      // Ignore the second around each switch.
      const nearEdge = schedule.seatbelt.some((i) => Math.abs(i.startSec - t) < 2 || Math.abs(i.endSec - t) < 2);
      if (!nearEdge) expect(inside).toBe(seatbeltAt(zrhJfk, t));
    }
  });

  it("plans a long-haul service between belt-off and the top of descent", () => {
    const ids = schedule.blocks.map((b) => b.id);
    expect(ids).toEqual(["main-meal", "duty-free", "rest", "crew-rest-1", "crew-rest-2", "pre-landing"]);
    for (const b of schedule.blocks) {
      expect(b.endSec).toBeGreaterThan(b.startSec);
      expect(b.startSec).toBeGreaterThanOrEqual(schedule.beltOffSec!);
      expect(b.endSec).toBeLessThanOrEqual(p.topOfDescentSec);
    }
    // Service blocks never overlap each other.
    const service = schedule.blocks.filter((b) => b.lane === "service");
    for (let i = 1; i < service.length; i++) expect(service[i].startSec).toBeGreaterThanOrEqual(service[i - 1].endSec);
  });

  it("splits the rest period into two crew-rest shifts", () => {
    const rest = schedule.blocks.find((b) => b.id === "rest")!;
    const [a, b] = schedule.blocks.filter((x) => x.lane === "crew");
    expect(a.startSec).toBe(rest.startSec);
    expect(a.endSec).toBe(b.startSec);
    expect(b.endSec).toBe(rest.endSec);
  });

  it("names the meals after local time: lunch out of Zurich, a light meal before New York", () => {
    expect(schedule.blocks.find((b) => b.id === "main-meal")!.meal).toBe("lunch");
    expect(schedule.blocks.find((b) => b.id === "pre-landing")!.meal).toBe("light");
  });

  it("serves dinner after an evening departure and breakfast before a morning arrival", () => {
    // New York 18:30 local → Zurich the next morning.
    const plan = createFlightPlan({ origin: JFK, destination: ZRH, departureUnix: utc("2026-12-12T23:30:00Z") });
    const s = buildCabinSchedule(plan);
    expect(s.blocks.find((b) => b.id === "main-meal")!.meal).toBe("dinner");
    expect(s.blocks.find((b) => b.id === "pre-landing")!.meal).toBe("breakfast");
  });

  it("lists checks and announcements in order, from doors armed to doors disarmed", () => {
    const ids = schedule.milestones.map((m) => m.id);
    expect(ids[0]).toBe("doors-armed");
    expect(ids.at(-1)).toBe("doors-disarmed");
    expect(ids).toContain("belt-off");
    expect(ids).toContain("belt-on");
    for (let i = 1; i < schedule.milestones.length; i++) {
      expect(schedule.milestones[i].atSec).toBeGreaterThanOrEqual(schedule.milestones[i - 1].atSec);
    }
    const secure = schedule.milestones.find((m) => m.id === "cabin-secure-landing")!;
    expect(secure.atSec).toBeLessThan(p.landingSec);
    expect(secure.atSec).toBeGreaterThan(p.topOfDescentSec);
  });

  it("finds the block in progress", () => {
    const meal = schedule.blocks.find((b) => b.id === "main-meal")!;
    expect(activeBlock(schedule, meal.startSec + 60, "service")?.id).toBe("main-meal");
    expect(activeBlock(schedule, meal.startSec - 60, "service")).toBeNull();
    const rest = schedule.blocks.find((b) => b.id === "crew-rest-2")!;
    expect(activeBlock(schedule, rest.startSec + 1, "crew")?.id).toBe("crew-rest-2");
  });

  it("plans a single snack service on a short flight", () => {
    const plan = createFlightPlan({ origin: GVA, destination: LHR, departureUnix: utc("2026-12-12T08:00:00Z") });
    const s = buildCabinSchedule(plan);
    expect(s.blocks.map((b) => b.id)).toEqual(["service"]);
    expect(s.blocks[0].meal).toBe("snack");
  });

  it("plans a medium-haul meal without rest or crew rest", () => {
    const plan = createFlightPlan({ origin: ZRH, destination: TLV, departureUnix: utc("2026-12-12T09:00:00Z") });
    const s = buildCabinSchedule(plan);
    expect(s.blocks.map((b) => b.id)).toEqual(["main-meal", "duty-free", "drinks-round"]);
    expect(s.blocks.some((b) => b.lane === "crew")).toBe(false);
  });

  it("gives an overnight long haul a crew rest", () => {
    const plan = createFlightPlan({ origin: ZRH, destination: SIN, departureUnix: utc("2026-12-12T21:40:00Z") });
    const s = buildCabinSchedule(plan);
    expect(s.blocks.filter((b) => b.lane === "crew")).toHaveLength(2);
    expect(s.blocks.find((b) => b.id === "main-meal")!.meal).toBe("dinner");
  });

  it("has no service at all on a hop that barely leaves the ground", () => {
    const plan = createFlightPlan({ origin: ZRH, destination: BSL, departureUnix: utc("2026-12-12T08:00:00Z") });
    const s = buildCabinSchedule(plan);
    expect(s.blocks).toEqual([]);
    if (s.beltOffSec === null) expect(s.beltOnSec).toBeNull();
  });
});

describe("lightingScenes", () => {
  const plan = createFlightPlan({ origin: ZRH, destination: JFK, departureUnix: utc("2026-12-12T12:10:00Z") });
  const schedule = buildCabinSchedule(plan);
  const scenes = lightingScenes(plan, schedule);

  it("covers the whole timeline without gaps", () => {
    expect(scenes[0].startSec).toBe(0);
    expect(scenes.at(-1)!.endSec).toBe(plan.profile.totalSec);
    for (let i = 1; i < scenes.length; i++) {
      expect(scenes[i].startSec).toBe(scenes[i - 1].endSec);
      expect(scenes[i].scene).not.toBe(scenes[i - 1].scene);
    }
  });

  it("follows the service: dining, night during the rest, a wake-up before the second meal", () => {
    expect(scenes.map((s) => s.scene)).toEqual([
      "boarding",
      "takeoff",
      "cruise",
      "dining",
      "cruise",
      "night",
      "wake-up",
      "dining",
      "cruise",
      "landing",
      "arrival",
    ]);
    const rest = schedule.blocks.find((b) => b.id === "rest")!;
    expect(lightingSceneAt(plan, schedule, (rest.startSec + rest.endSec) / 2)).toBe("night");
  });
});
