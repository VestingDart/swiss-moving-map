import { describe, expect, it } from "vitest";
import { createFlightPlan } from "./plan";
import { formatLatLng, navLog, routeCrossings, timeAtDistance, verticalProfile } from "./nav-log";
import { sampleProfile } from "./performance";
import { GVA, JFK, LHR, NRT, SFO, SIN, ZRH } from "./test/fixtures";
import type { Airport } from "./types";

const utc = (iso: string) => Date.parse(iso) / 1000;
const JNB: Airport = { ...ZRH, iata: "JNB", icao: "FAOR", city: "Johannesburg", countryCode: "ZA", position: { lat: -26.1392, lng: 28.246 }, elevationFt: 5558, timezone: "Africa/Johannesburg" };

describe("formatLatLng", () => {
  it("writes degrees and minutes with hemispheres", () => {
    expect(formatLatLng({ lat: 52.5, lng: -20 })).toBe("5230N 02000W");
    expect(formatLatLng({ lat: -33.9, lng: 151.2 })).toBe("3354S 15112E");
    expect(formatLatLng({ lat: 0, lng: 0 })).toBe("0000N 00000E");
  });

  it("rounds 59.6 minutes up to the next degree", () => {
    expect(formatLatLng({ lat: 47.9934, lng: 8.0 })).toBe("4800N 00800E");
  });
});

describe("routeCrossings", () => {
  it("crosses every 10th meridian on the way from Zurich to New York", () => {
    const crossings = routeCrossings(ZRH.position, JFK.position);
    expect(crossings.map((c) => c.position.lng)).toEqual([0, -10, -20, -30, -40, -50, -60, -70]);
    expect(crossings.every((c) => c.axis === "meridian")).toBe(true);
    for (let i = 1; i < crossings.length; i++) expect(crossings[i].fraction).toBeGreaterThan(crossings[i - 1].fraction);
  });

  it("uses parallels on a north–south route", () => {
    const crossings = routeCrossings(ZRH.position, JNB.position);
    expect(crossings.every((c) => c.axis === "parallel")).toBe(true);
    expect(crossings.map((c) => c.position.lat)).toEqual([40, 30, 20, 10, 0, -10, -20]);
  });

  it("handles the antimeridian", () => {
    const crossings = routeCrossings(NRT.position, SFO.position);
    const lngs = crossings.map((c) => c.position.lng);
    expect(lngs[0]).toBe(150);
    expect(lngs).toContain(-180);
    expect(lngs.at(-1)).toBe(-130);
  });
});

describe("timeAtDistance", () => {
  const plan = createFlightPlan({ origin: ZRH, destination: JFK, departureUnix: utc("2026-12-12T12:10:00Z") });
  const p = plan.profile;

  it("finds the top of climb and top of descent", () => {
    expect(timeAtDistance(p, p.topOfClimbKm)).toBeCloseTo(p.topOfClimbSec, 0);
    expect(timeAtDistance(p, p.topOfDescentKm)).toBeCloseTo(p.topOfDescentSec, 0);
  });

  it("is the inverse of the distance flown", () => {
    for (const km of [50, 1000, 3000, 6000]) {
      expect(sampleProfile(p, timeAtDistance(p, km)).distanceKm).toBeCloseTo(km, 0);
    }
  });
});

describe("navLog", () => {
  it("lists departure, T/C, checkpoints, T/D and arrival in flight order", () => {
    const plan = createFlightPlan({ origin: ZRH, destination: JFK, departureUnix: utc("2026-12-12T12:10:00Z") });
    const log = navLog(plan);
    expect(log[0]).toMatchObject({ name: "LSZH", kind: "departure", distanceKm: 0 });
    expect(log.at(-1)).toMatchObject({ name: "KJFK", kind: "arrival" });
    expect(log.map((f) => f.kind).filter((k) => k !== "checkpoint")).toEqual(["departure", "toc", "tod", "arrival"]);
    expect(log.filter((f) => f.kind === "checkpoint").map((f) => f.name.split(" ")[1])).toEqual([
      "00000E",
      "01000W",
      "02000W",
      "03000W",
      "04000W",
      "05000W",
      "06000W",
      "07000W",
    ]);
    for (let i = 1; i < log.length; i++) {
      expect(log[i].distanceKm).toBeGreaterThanOrEqual(log[i - 1].distanceKm);
      expect(log[i].elapsedSec).toBeGreaterThanOrEqual(log[i - 1].elapsedSec);
    }
    // Ocean checkpoints are passed at cruise level.
    const midAtlantic = log.find((f) => f.name.endsWith("03000W"))!;
    expect(midAtlantic.altitudeFt).toBe(plan.profile.cruiseAltitudeFt);
  });

  it("leaves out checkpoints right next to the airports", () => {
    // Eastbound to Singapore: 10°E is crossed only ~110 km after Zurich.
    const plan = createFlightPlan({ origin: ZRH, destination: SIN, departureUnix: utc("2026-12-12T21:40:00Z") });
    const names = navLog(plan)
      .filter((f) => f.kind === "checkpoint")
      .map((f) => f.name.split(" ")[1]);
    expect(names[0]).toBe("02000E");
    expect(names.at(-1)).toBe("10000E");
  });

  it("gives a short hop at most a checkpoint or two", () => {
    // Geneva → London runs more north than west, so it reports 50°N.
    const plan = createFlightPlan({ origin: GVA, destination: LHR, departureUnix: utc("2026-12-12T08:00:00Z") });
    const checkpoints = navLog(plan).filter((f) => f.kind === "checkpoint");
    expect(checkpoints.map((f) => f.name.slice(0, 5))).toEqual(["5000N"]);
  });
});

describe("verticalProfile", () => {
  it("climbs from the departure elevation to cruise and descends to the arrival elevation", () => {
    const plan = createFlightPlan({ origin: ZRH, destination: JFK, departureUnix: utc("2026-12-12T12:10:00Z") });
    const points = verticalProfile(plan.profile);
    expect(points[0].distanceKm).toBe(0);
    expect(points[0].altitudeFt).toBe(ZRH.elevationFt);
    expect(points.at(-1)!.altitudeFt).toBeCloseTo(JFK.elevationFt, 6);
    expect(Math.max(...points.map((p) => p.altitudeFt))).toBe(plan.profile.cruiseAltitudeFt);
    for (let i = 1; i < points.length; i++) {
      expect(points[i].distanceKm).toBeGreaterThanOrEqual(points[i - 1].distanceKm);
      expect(points[i].elapsedSec).toBeGreaterThan(points[i - 1].elapsedSec);
    }
  });
});
