import { describe, it, expect } from "vitest";
import {
  AIRCRAFT,
  aircraftForDistance,
  buildFlightProfile,
  cruiseTasKts,
  sampleProfile,
  windAtAltitudeKts,
  type FlightProfile,
} from "./performance";
import { cruiseAltitudeForDistance, haversineKm } from "./route";
import { ZRH, JFK, GVA, BSL } from "./test/fixtures";

const profileFor = (distanceKm: number, extra: { wind?: number; e0?: number; e1?: number } = {}): FlightProfile =>
  buildFlightProfile(distanceKm, {
    cruiseAltitudeFt: cruiseAltitudeForDistance(distanceKm),
    aircraft: aircraftForDistance(distanceKm),
    windComponentKts: extra.wind,
    originElevationFt: extra.e0,
    destinationElevationFt: extra.e1,
  });

describe("aircraftForDistance", () => {
  it("uses a regional jet for short hops and a widebody for long hauls", () => {
    expect(aircraftForDistance(300)).toBe(AIRCRAFT.A220);
    expect(aircraftForDistance(2500)).toBe(AIRCRAFT.A21N);
    expect(aircraftForDistance(6300)).toBe(AIRCRAFT.A333);
    expect(aircraftForDistance(10300)).toBe(AIRCRAFT.B77W);
  });
});

describe("cruiseTasKts", () => {
  it("is Mach-limited at high altitude (A330 at FL380 ≈ 470 kt)", () => {
    expect(cruiseTasKts(38000, AIRCRAFT.A333)).toBeCloseTo(470.4, 0);
  });

  it("is IAS-limited at low altitude (300 kt IAS at FL100 ≈ 349 kt TAS)", () => {
    expect(cruiseTasKts(10000, AIRCRAFT.A333)).toBeGreaterThan(340);
    expect(cruiseTasKts(10000, AIRCRAFT.A333)).toBeLessThan(355);
  });
});

describe("windAtAltitudeKts", () => {
  it("is full strength at FL380 and above, and fades out towards the ground", () => {
    expect(windAtAltitudeKts(60, 38000)).toBe(60);
    expect(windAtAltitudeKts(60, 41000)).toBe(60);
    expect(windAtAltitudeKts(60, 19000)).toBeCloseTo(15, 6);
    expect(windAtAltitudeKts(60, 0)).toBe(0);
  });
});

describe("buildFlightProfile", () => {
  const d = haversineKm(ZRH.position, JFK.position);
  const profile = profileFor(d, { e0: ZRH.elevationFt, e1: JFK.elevationFt });

  it("rejects non-positive distances", () => {
    expect(() => profileFor(0)).toThrow(RangeError);
  });

  it("legs are contiguous in time and distance and cover the whole route", () => {
    let t = 0;
    let km = 0;
    for (const leg of profile.legs) {
      expect(leg.startSec).toBeCloseTo(t, 6);
      expect(leg.startKm).toBeCloseTo(km, 6);
      expect(leg.durationSec).toBeGreaterThan(0);
      t += leg.durationSec;
      km += leg.distanceKm;
    }
    expect(t).toBeCloseTo(profile.totalSec, 6);
    expect(km).toBeCloseTo(d, 3);
  });

  it("starts and ends at the airport elevations", () => {
    expect(profile.legs[0].startAltFt).toBe(ZRH.elevationFt);
    expect(profile.legs.at(-1)!.endAltFt).toBe(JFK.elevationFt);
  });

  it("reaches the requested cruise altitude on long routes", () => {
    expect(profile.cruiseAltitudeFt).toBe(38000);
    expect(profile.compressed).toBe(false);
  });

  it("puts top of climb and top of descent at realistic distances (~150–350 km)", () => {
    expect(profile.topOfClimbKm).toBeGreaterThan(150);
    expect(profile.topOfClimbKm).toBeLessThan(350);
    expect(d - profile.topOfDescentKm).toBeGreaterThan(150);
    expect(d - profile.topOfDescentKm).toBeLessThan(350);
  });

  it("orders the key events correctly", () => {
    expect(profile.offBlockSec).toBeLessThan(profile.takeoffSec);
    expect(profile.takeoffSec).toBeLessThan(profile.topOfClimbSec);
    expect(profile.topOfClimbSec).toBeLessThan(profile.topOfDescentSec);
    expect(profile.topOfDescentSec).toBeLessThan(profile.landingSec);
    expect(profile.landingSec).toBeLessThan(profile.onBlockSec);
    expect(profile.onBlockSec).toBe(profile.totalSec);
  });

  it("lowers the cruise altitude on short routes so climb and descent still fit (ZRH → GVA)", () => {
    const shortD = haversineKm(ZRH.position, GVA.position);
    const p = profileFor(shortD, { e0: ZRH.elevationFt, e1: GVA.elevationFt });
    expect(p.cruiseAltitudeFt).toBeLessThan(cruiseAltitudeForDistance(shortD));
    expect(p.cruiseAltitudeFt).toBeGreaterThanOrEqual(15000);
    expect(p.legs.some((l) => l.phase === "CRUISE")).toBe(true);
    expect(p.compressed).toBe(false);
  });

  it("still produces a valid profile for a very short hop (ZRH → BSL, 78 km)", () => {
    const tinyD = haversineKm(ZRH.position, BSL.position);
    const p = profileFor(tinyD, { e0: ZRH.elevationFt, e1: BSL.elevationFt });
    const km = p.legs.reduce((acc, l) => acc + l.distanceKm, 0);
    expect(km).toBeCloseTo(tinyD, 3);
    expect(p.cruiseAltitudeFt).toBeGreaterThan(ZRH.elevationFt);
  });

  it("compresses the airborne legs when even the lowest altitude does not fit", () => {
    const p = profileFor(20);
    expect(p.compressed).toBe(true);
    const km = p.legs.reduce((acc, l) => acc + l.distanceKm, 0);
    expect(km).toBeCloseTo(20, 6);
    expect(p.legs.some((l) => l.phase === "CRUISE")).toBe(false);
  });

  it("a tailwind shortens the flight and a headwind lengthens it", () => {
    const calm = profileFor(d);
    const tail = profileFor(d, { wind: 50 });
    const head = profileFor(d, { wind: -50 });
    expect(tail.totalSec).toBeLessThan(calm.totalSec);
    expect(head.totalSec).toBeGreaterThan(calm.totalSec);
    expect(head.cruiseGsKts).toBeCloseTo(head.cruiseTasKts - 50, 6);
  });
});

describe("sampleProfile", () => {
  const d = haversineKm(ZRH.position, JFK.position);
  const profile = profileFor(d, { e0: ZRH.elevationFt, e1: JFK.elevationFt, wind: -40 });

  it("is parked at the origin gate at t = 0", () => {
    const s = sampleProfile(profile, 0);
    expect(s.phase).toBe("AT_GATE");
    expect(s.distanceKm).toBe(0);
    expect(s.groundSpeedKts).toBe(0);
    expect(s.altitudeFt).toBe(ZRH.elevationFt);
  });

  it("is parked at the destination gate after the timeline", () => {
    const s = sampleProfile(profile, profile.totalSec + 3600);
    expect(s.phase).toBe("AT_GATE");
    expect(s.distanceKm).toBeCloseTo(d, 6);
    expect(s.groundSpeedKts).toBe(0);
  });

  it("is continuous: no jumps in distance or altitude across leg boundaries", () => {
    for (const leg of profile.legs.slice(1)) {
      const before = sampleProfile(profile, leg.startSec - 1e-3);
      const after = sampleProfile(profile, leg.startSec + 1e-3);
      expect(Math.abs(after.distanceKm - before.distanceKm)).toBeLessThan(0.01);
      expect(Math.abs(after.altitudeFt - before.altitudeFt)).toBeLessThan(1);
    }
  });

  it("distance never decreases and stays within the route", () => {
    let previous = -1;
    for (let t = 0; t <= profile.totalSec; t += 30) {
      const s = sampleProfile(profile, t);
      expect(s.distanceKm).toBeGreaterThanOrEqual(previous - 1e-9);
      expect(s.distanceKm).toBeLessThanOrEqual(d + 1e-9);
      previous = s.distanceKm;
    }
  });

  it("flies at cruise altitude and cruise ground speed mid-flight", () => {
    const s = sampleProfile(profile, (profile.topOfClimbSec + profile.topOfDescentSec) / 2);
    expect(s.phase).toBe("CRUISE");
    expect(s.altitudeFt).toBe(38000);
    expect(s.groundSpeedKts).toBeCloseTo(profile.cruiseGsKts, 6);
    expect(s.trueAirspeedKts).toBeCloseTo(profile.cruiseTasKts, 6);
    expect(s.verticalSpeedFpm).toBe(0);
  });

  it("climbs after take-off and descends before landing", () => {
    expect(sampleProfile(profile, profile.takeoffSec + 300).verticalSpeedFpm).toBeGreaterThan(1000);
    expect(sampleProfile(profile, profile.topOfDescentSec + 300).verticalSpeedFpm).toBeLessThan(-1000);
  });

  it("shows a taxi speed while taxiing without moving along the route", () => {
    const s = sampleProfile(profile, profile.offBlockSec + 120);
    expect(s.phase).toBe("TAXI_OUT");
    expect(s.distanceKm).toBe(0);
    expect(s.groundSpeedKts).toBeGreaterThan(0);
    expect(s.groundSpeedKts).toBeLessThan(30);
  });
});
