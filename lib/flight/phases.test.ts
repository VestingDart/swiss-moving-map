import { describe, it, expect } from "vitest";
import { buildPhaseTimeline, PHASE_ORDER, seatbeltSignOn, segmentAt } from "./phases";

describe("buildPhaseTimeline", () => {
  const longHaul = buildPhaseTimeline(6309); // ZRH → JFK
  const shortHop = buildPhaseTimeline(230); // ZRH → GVA

  it("contains every phase exactly once, in flight order", () => {
    expect(longHaul.map((s) => s.phase)).toEqual(PHASE_ORDER);
    expect(shortHop.map((s) => s.phase)).toEqual(PHASE_ORDER);
  });

  it("covers 0–100 % without gaps or overlaps", () => {
    for (const timeline of [longHaul, shortHop]) {
      expect(timeline[0].startPct).toBe(0);
      expect(timeline.at(-1)!.endPct).toBe(100);
      for (let i = 1; i < timeline.length; i++) {
        expect(timeline[i].startPct).toBeCloseTo(timeline[i - 1].endPct, 9);
        expect(timeline[i].startSec).toBeCloseTo(timeline[i - 1].endSec, 9);
      }
    }
  });

  it("durations are positive and add up to the timeline length", () => {
    for (const timeline of [longHaul, shortHop]) {
      const total = timeline.reduce((acc, s) => acc + s.durationMinutes, 0);
      expect(total * 60).toBeCloseTo(timeline.at(-1)!.endSec, 6);
      for (const s of timeline) expect(s.durationMinutes).toBeGreaterThan(0);
    }
  });

  it("cruise dominates a long haul (> 80 % of the timeline)", () => {
    const cruise = longHaul.find((s) => s.phase === "CRUISE")!;
    expect(cruise.endPct - cruise.startPct).toBeGreaterThan(80);
  });

  it("a short hop is dominated by ground, climb and descent (cruise < 25 %)", () => {
    const cruise = shortHop.find((s) => s.phase === "CRUISE")!;
    expect(cruise.endPct - cruise.startPct).toBeLessThan(25);
  });

  it("ground phases cover no distance; the airborne phases cover the route", () => {
    for (const phase of ["AT_GATE", "TAXI_OUT", "TAXI_IN"] as const) {
      const s = longHaul.find((x) => x.phase === phase)!;
      expect(s.endDistanceKm - s.startDistanceKm).toBe(0);
    }
    expect(longHaul.at(-1)!.endDistanceKm).toBeCloseTo(6309, 3);
  });

  it("cruises at the altitude from cruiseAltitudeForDistance on long routes", () => {
    const cruise = longHaul.find((s) => s.phase === "CRUISE")!;
    expect(cruise.startAltitudeFt).toBe(38000);
    expect(cruise.endAltitudeFt).toBe(38000);
  });

  it("respects airport elevations when given", () => {
    const t = buildPhaseTimeline(6309, { originElevationFt: 1416, destinationElevationFt: 13 });
    expect(t[0].startAltitudeFt).toBe(1416);
    expect(t.at(-1)!.endAltitudeFt).toBe(13);
  });
});

describe("segmentAt", () => {
  const timeline = buildPhaseTimeline(6309);

  it("finds the active phase for a time", () => {
    expect(segmentAt(timeline, 0).phase).toBe("AT_GATE");
    const cruise = timeline.find((s) => s.phase === "CRUISE")!;
    expect(segmentAt(timeline, (cruise.startSec + cruise.endSec) / 2).phase).toBe("CRUISE");
  });

  it("clamps after the end of the timeline", () => {
    expect(segmentAt(timeline, 1e9).phase).toBe("TAXI_IN");
  });
});

describe("seatbeltSignOn", () => {
  it("is on for ground movement, take-off, approach and landing", () => {
    for (const phase of ["TAXI_OUT", "TAKEOFF", "APPROACH", "LANDING", "TAXI_IN"] as const) {
      expect(seatbeltSignOn(phase, 0)).toBe(true);
    }
  });

  it("is off at the gate and in cruise", () => {
    expect(seatbeltSignOn("AT_GATE", 0)).toBe(false);
    expect(seatbeltSignOn("CRUISE", 38000)).toBe(false);
  });

  it("switches off in the climb above 10 000 ft above the airport", () => {
    expect(seatbeltSignOn("CLIMB", 8000)).toBe(true);
    expect(seatbeltSignOn("CLIMB", 12000)).toBe(false);
    expect(seatbeltSignOn("CLIMB", 12000, 5000)).toBe(true);
  });
});
