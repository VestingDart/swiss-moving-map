import { describe, it, expect } from "vitest";
import { averageWindComponentKts, createFlightPlan, defaultFlightNumber, westerlyWindKts } from "./plan";
import { computeFlightState } from "./simulate";
import { haversineKm } from "./route";
import { GVA, JFK, NRT, SFO, ZRH } from "./test/fixtures";

const departure = Date.parse("2026-12-12T11:30:00Z") / 1000;

describe("wind model", () => {
  it("peaks in the mid-latitudes and is weak at the equator", () => {
    expect(westerlyWindKts(38)).toBeCloseTo(70, 6);
    expect(westerlyWindKts(-38)).toBeCloseTo(70, 6);
    expect(westerlyWindKts(0)).toBeLessThan(10);
  });

  it("gives westbound transatlantic flights a headwind and eastbound ones a tailwind", () => {
    expect(averageWindComponentKts(ZRH.position, JFK.position)).toBeLessThan(-20);
    expect(averageWindComponentKts(JFK.position, ZRH.position)).toBeGreaterThan(20);
  });
});

describe("createFlightPlan", () => {
  const plan = createFlightPlan({ origin: ZRH, destination: JFK, departureUnix: departure });

  it("refuses identical origin and destination", () => {
    expect(() => createFlightPlan({ origin: ZRH, destination: ZRH, departureUnix: departure })).toThrow();
  });

  it("derives distance, aircraft and timeline", () => {
    expect(plan.distanceKm).toBeCloseTo(haversineKm(ZRH.position, JFK.position), 6);
    expect(plan.aircraft.type).toContain("A330");
    expect(plan.phases[0].phase).toBe("AT_GATE");
    expect(plan.arrivalUnix).toBeGreaterThan(plan.landingUnix);
    expect(plan.landingUnix).toBeGreaterThan(plan.departureUnix);
    expect(plan.timelineStartUnix).toBeLessThan(plan.departureUnix);
  });

  it("westbound ZRH → JFK takes longer than eastbound JFK → ZRH", () => {
    const back = createFlightPlan({ origin: JFK, destination: ZRH, departureUnix: departure });
    expect(plan.arrivalUnix - plan.departureUnix).toBeGreaterThan(back.arrivalUnix - back.departureUnix);
  });

  it("uses a custom flight number when given", () => {
    const custom = createFlightPlan({ origin: ZRH, destination: JFK, departureUnix: departure, flightNumber: " XY 123 " });
    expect(custom.flightNumber).toBe("XY 123");
  });
});

describe("defaultFlightNumber", () => {
  it("is deterministic, even when leaving Switzerland and odd when flying towards it", () => {
    const out = defaultFlightNumber(ZRH, JFK, 6309);
    expect(defaultFlightNumber(ZRH, JFK, 6309)).toBe(out);
    expect(Number(out.split(" ")[1]) % 2).toBe(0);
    expect(Number(defaultFlightNumber(JFK, ZRH, 6309).split(" ")[1]) % 2).toBe(1);
  });

  it("long-haul flights get low numbers", () => {
    expect(Number(defaultFlightNumber(ZRH, JFK, 6309).split(" ")[1])).toBeLessThan(200);
    expect(Number(defaultFlightNumber(ZRH, GVA, 230).split(" ")[1])).toBeGreaterThanOrEqual(1000);
  });
});

describe("computeFlightState", () => {
  const plan = createFlightPlan({ origin: ZRH, destination: JFK, departureUnix: departure });
  const total = plan.profile.totalSec;

  it("starts at the origin gate", () => {
    const s = computeFlightState(plan, 0, 60, true);
    expect(s.phase).toBe("AT_GATE");
    expect(s.status).toBe("running");
    expect(haversineKm(s.currentPosition!, ZRH.position)).toBeLessThan(0.01);
    expect(s.progressPct).toBe(0);
    expect(s.simTimeUnix).toBe(plan.timelineStartUnix);
  });

  it("ends at the destination gate with status 'arrived'", () => {
    const s = computeFlightState(plan, total + 10, 60, true);
    expect(s.phase).toBe("AT_GATE");
    expect(s.status).toBe("arrived");
    expect(haversineKm(s.currentPosition!, JFK.position)).toBeLessThan(0.01);
    expect(s.progressPct).toBeCloseTo(100, 6);
    expect(s.distanceRemainingKm).toBe(0);
  });

  it("reports cruise data mid-flight", () => {
    const mid = (plan.profile.topOfClimbSec + plan.profile.topOfDescentSec) / 2;
    const s = computeFlightState(plan, mid, 60, false);
    expect(s.status).toBe("paused");
    expect(s.phase).toBe("CRUISE");
    expect(s.altitudeFt).toBe(38000);
    expect(s.mach).toBeCloseTo(0.82, 2);
    expect(s.outsideAirTempC).toBe(-56.5);
    expect(s.distanceFlownKm + s.distanceRemainingKm).toBeCloseTo(plan.distanceKm, 6);
    // Westbound across the Atlantic the track turns from WNW towards WSW.
    expect(s.headingDeg).toBeGreaterThan(240);
    expect(s.headingDeg).toBeLessThan(300);
  });

  it("progress and simulated time increase monotonically", () => {
    let progress = -1;
    let time = -Infinity;
    for (let t = 0; t <= total; t += 120) {
      const s = computeFlightState(plan, t, 60, true);
      expect(s.progressPct).toBeGreaterThanOrEqual(progress);
      expect(s.simTimeUnix!).toBeGreaterThan(time);
      progress = s.progressPct;
      time = s.simTimeUnix!;
    }
  });

  it("counts down the time to landing", () => {
    const s = computeFlightState(plan, plan.profile.landingSec - 600, 60, true);
    expect(s.timeToLandingSec).toBeCloseTo(600, 6);
    expect(computeFlightState(plan, total, 60, true).timeToLandingSec).toBe(0);
  });

  it("handles routes across the date line (NRT → SFO)", () => {
    const pacific = createFlightPlan({ origin: NRT, destination: SFO, departureUnix: departure });
    const s = computeFlightState(pacific, pacific.profile.totalSec / 2, 60, true);
    expect(Math.abs(s.currentPosition!.lng)).toBeGreaterThan(150);
    expect(s.headingDeg).toBeGreaterThan(30);
    expect(s.headingDeg).toBeLessThan(120);
  });
});
