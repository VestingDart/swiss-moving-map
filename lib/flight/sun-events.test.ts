import { describe, expect, it } from "vitest";
import { createFlightPlan } from "./plan";
import {
  horizonDipDeg,
  nextSunEvent,
  nightFlightSec,
  sunAlongFlight,
  sunEventsForFlight,
  sunriseElevationDeg,
} from "./sun-events";
import { JFK, SIN, ZRH } from "./test/fixtures";

const utc = (iso: string) => Date.parse(iso) / 1000;

describe("horizon dip", () => {
  it("is zero on the ground and about 3° at cruise altitude", () => {
    expect(horizonDipDeg(0)).toBe(0);
    expect(horizonDipDeg(37_000)).toBeGreaterThan(3);
    expect(horizonDipDeg(37_000)).toBeLessThan(3.5);
    expect(sunriseElevationDeg(0)).toBeCloseTo(-0.833, 3);
  });
});

describe("sunEventsForFlight", () => {
  it("finds the sunrise on an overnight flight to Singapore", () => {
    // Departs Zurich 22:40 local on 12 Dec 2026, arrives the next afternoon.
    const plan = createFlightPlan({ origin: ZRH, destination: SIN, departureUnix: utc("2026-12-12T21:40:00Z") });
    const events = sunEventsForFlight(plan);
    const sunrise = events.find((e) => e.type === "sunrise");
    expect(sunrise).toBeDefined();
    // Sunrise somewhere over Asia, a few hours before landing.
    expect(sunrise!.position.lng).toBeGreaterThan(50);
    expect(sunrise!.unix).toBeLessThan(plan.landingUnix);
    expect(nextSunEvent(events, 0)).toEqual(events[0]);
    expect(nextSunEvent(events, plan.profile.totalSec)).toBeNull();
  });

  it("alternates sunrise and sunset", () => {
    const plan = createFlightPlan({ origin: JFK, destination: ZRH, departureUnix: utc("2026-06-21T22:00:00Z") });
    const events = sunEventsForFlight(plan);
    for (let i = 1; i < events.length; i++) expect(events[i].type).not.toBe(events[i - 1].type);
  });

  it("reports nothing on a short daytime hop", () => {
    const plan = createFlightPlan({ origin: ZRH, destination: JFK, departureUnix: utc("2026-06-21T07:00:00Z") });
    // Summer morning westbound: the sun stays up all the way to New York.
    expect(sunEventsForFlight(plan)).toEqual([]);
  });
});

describe("sunAlongFlight", () => {
  it("samples the whole timeline and agrees with the sunrise it contains", () => {
    const plan = createFlightPlan({ origin: ZRH, destination: SIN, departureUnix: utc("2026-12-12T21:40:00Z") });
    const samples = sunAlongFlight(plan, 61);
    expect(samples).toHaveLength(61);
    expect(samples[0].elapsedSec).toBe(0);
    expect(samples.at(-1)!.elapsedSec).toBe(plan.profile.totalSec);
    // Night at departure from Zurich, daylight on arrival in Singapore.
    expect(samples[0].sunDeg).toBeLessThan(0);
    expect(samples.at(-1)!.sunDeg).toBeGreaterThan(0);
    const sunrise = sunEventsForFlight(plan).find((e) => e.type === "sunrise")!;
    for (const s of samples) {
      if (Math.abs(s.elapsedSec - sunrise.elapsedSec) < 900) continue;
      expect(s.sunDeg > 0).toBe(s.elapsedSec > sunrise.elapsedSec);
    }
  });
});

describe("nightFlightSec", () => {
  it("is zero for a daytime flight and most of an overnight flight", () => {
    const day = createFlightPlan({ origin: ZRH, destination: JFK, departureUnix: utc("2026-06-21T07:00:00Z") });
    expect(nightFlightSec(day)).toBe(0);

    const overnight = createFlightPlan({ origin: ZRH, destination: SIN, departureUnix: utc("2026-12-12T21:40:00Z") });
    const flightSec = overnight.profile.landingSec - overnight.profile.takeoffSec;
    const night = nightFlightSec(overnight);
    expect(night).toBeGreaterThan(0.4 * flightSec);
    expect(night).toBeLessThan(flightSec);
  });
});
