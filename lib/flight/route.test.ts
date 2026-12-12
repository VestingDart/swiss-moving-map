import { describe, it, expect } from "vitest";
import {
  haversineKm,
  initialBearing,
  greatCirclePoints,
  cruiseAltitudeForDistance,
  estimateFlightTimeMinutes,
  interpolateGreatCircle,
  finalBearing,
  trackAtFraction,
  destinationPoint,
  normalizeLng,
  unwrapLongitudes,
} from "./route";
import type { LatLng } from "./types";

// Reference airport coordinates (decimal degrees).
const ZRH: LatLng = { lat: 47.4647, lng: 8.5492 };
const LHR: LatLng = { lat: 51.4700, lng: -0.4543 };
const JFK: LatLng = { lat: 40.6413, lng: -73.7781 };
const SIN: LatLng = { lat: 1.3644, lng: 103.9915 };
const CPT: LatLng = { lat: -33.97, lng: 18.60 };

describe("haversineKm", () => {
  it("ZRH → LHR is approximately 780 km", () => {
    expect(Math.abs(haversineKm(ZRH, LHR) - 780)).toBeLessThanOrEqual(10);
  });

  it("ZRH → JFK is approximately 6320 km", () => {
    expect(Math.abs(haversineKm(ZRH, JFK) - 6320)).toBeLessThanOrEqual(20);
  });

  it("ZRH → SIN is approximately 10310 km", () => {
    expect(Math.abs(haversineKm(ZRH, SIN) - 10310)).toBeLessThanOrEqual(30);
  });

  it("distance from a point to itself is 0", () => {
    expect(haversineKm(ZRH, ZRH)).toBe(0);
  });

  it("distance to the antipode is approximately half the Earth's circumference (~20015 km)", () => {
    // Antipode of ZRH: negate latitude, shift longitude by 180°.
    const antipode: LatLng = { lat: -ZRH.lat, lng: ZRH.lng - 180 };
    expect(Math.abs(haversineKm(ZRH, antipode) - 20015)).toBeLessThanOrEqual(5);
  });

  it("is symmetric: d(a, b) == d(b, a)", () => {
    expect(haversineKm(ZRH, JFK)).toBeCloseTo(haversineKm(JFK, ZRH), 6);
  });
});

describe("initialBearing", () => {
  it("ZRH → JFK heads roughly northwest (290–305°)", () => {
    const bearing = initialBearing(ZRH, JFK);
    expect(bearing).toBeGreaterThanOrEqual(285);
    expect(bearing).toBeLessThanOrEqual(310);
  });

  it("ZRH → SIN heads roughly east-southeast (80–95°)", () => {
    const bearing = initialBearing(ZRH, SIN);
    expect(bearing).toBeGreaterThanOrEqual(75);
    expect(bearing).toBeLessThanOrEqual(100);
  });

  it("ZRH → CPT heads roughly south (170–180°)", () => {
    const bearing = initialBearing(ZRH, CPT);
    expect(bearing).toBeGreaterThanOrEqual(165);
    expect(bearing).toBeLessThanOrEqual(185);
  });

  it("returns NaN for identical points (bearing is undefined)", () => {
    expect(Number.isNaN(initialBearing(ZRH, ZRH))).toBe(true);
  });
});

describe("cruiseAltitudeForDistance", () => {
  // Representative real-world routes
  it("ZRH → MUC (280 km) → FL240", () => {
    expect(cruiseAltitudeForDistance(280)).toBe(24000);
  });

  it("ZRH → LHR (780 km) → FL330", () => {
    expect(cruiseAltitudeForDistance(780)).toBe(33000);
  });

  it("longer European route (2200 km) → FL370", () => {
    expect(cruiseAltitudeForDistance(2200)).toBe(37000);
  });

  it("ZRH → JFK (6320 km) → FL380", () => {
    expect(cruiseAltitudeForDistance(6320)).toBe(38000);
  });

  it("ZRH → SIN (10310 km) → FL400", () => {
    expect(cruiseAltitudeForDistance(10310)).toBe(40000);
  });

  // Boundary tests — verify the exact threshold values
  it("299 km (just below 300 threshold) → FL240", () => {
    expect(cruiseAltitudeForDistance(299)).toBe(24000);
  });

  it("300 km (first threshold) → FL330", () => {
    expect(cruiseAltitudeForDistance(300)).toBe(33000);
  });

  it("7999 km (just below 8000 threshold) → FL380", () => {
    expect(cruiseAltitudeForDistance(7999)).toBe(38000);
  });

  it("8000 km (last threshold) → FL400", () => {
    expect(cruiseAltitudeForDistance(8000)).toBe(40000);
  });
});

describe("greatCirclePoints", () => {
  it("returns the requested number of points", () => {
    expect(greatCirclePoints(ZRH, JFK, 10)).toHaveLength(10);
  });

  it("first point equals a (within 1 km)", () => {
    const pts = greatCirclePoints(ZRH, JFK, 10);
    expect(haversineKm(pts[0], ZRH)).toBeLessThan(1);
  });

  it("last point equals b (within 1 km)", () => {
    const pts = greatCirclePoints(ZRH, JFK, 10);
    expect(haversineKm(pts[9], JFK)).toBeLessThan(1);
  });

  it("midpoint lies north of the linear lat midpoint (great circle arcs poleward)", () => {
    // For a transatlantic westbound flight in the northern hemisphere, the
    // great-circle path arcs north of the rhumb line. The midpoint along
    // the great circle should therefore have a higher latitude than the
    // simple average of the endpoint latitudes.
    const pts = greatCirclePoints(ZRH, JFK, 11);
    const linearMidLat = (ZRH.lat + JFK.lat) / 2;
    expect(pts[5].lat).toBeGreaterThan(linearMidLat);
  });
});

describe("estimateFlightTimeMinutes (block time, no wind)", () => {
  it("returns 0 for a zero-length route", () => {
    expect(estimateFlightTimeMinutes(0)).toBe(0);
  });

  it("ZRH → LHR (788 km) takes about 1.5 h gate to gate", () => {
    const minutes = estimateFlightTimeMinutes(haversineKm(ZRH, LHR));
    expect(minutes).toBeGreaterThan(75);
    expect(minutes).toBeLessThan(105);
  });

  it("ZRH → JFK (6309 km) takes about 7.5–8 h gate to gate", () => {
    const minutes = estimateFlightTimeMinutes(haversineKm(ZRH, JFK));
    expect(minutes).toBeGreaterThan(7 * 60);
    expect(minutes).toBeLessThan(8.5 * 60);
  });

  it("ZRH → SIN (10304 km) takes about 12 h gate to gate", () => {
    const minutes = estimateFlightTimeMinutes(haversineKm(ZRH, SIN));
    expect(minutes).toBeGreaterThan(11 * 60);
    expect(minutes).toBeLessThan(13 * 60);
  });

  it("short hops have a much lower effective speed than long hauls", () => {
    const shortKmh = 230 / (estimateFlightTimeMinutes(230) / 60);
    const longKmh = 10000 / (estimateFlightTimeMinutes(10000) / 60);
    expect(shortKmh).toBeLessThan(longKmh / 2);
  });

  it("grows monotonically with distance", () => {
    let previous = 0;
    for (const d of [50, 150, 300, 800, 2500, 5000, 8000, 12000, 16000]) {
      const minutes = estimateFlightTimeMinutes(d);
      expect(minutes).toBeGreaterThan(previous);
      previous = minutes;
    }
  });
});

describe("interpolateGreatCircle", () => {
  it("returns the endpoints at f = 0 and f = 1", () => {
    expect(haversineKm(interpolateGreatCircle(ZRH, JFK, 0), ZRH)).toBeLessThan(0.001);
    expect(haversineKm(interpolateGreatCircle(ZRH, JFK, 1), JFK)).toBeLessThan(0.001);
  });

  it("agrees with greatCirclePoints at every sample", () => {
    const pts = greatCirclePoints(ZRH, SIN, 11);
    pts.forEach((p, i) => {
      expect(haversineKm(interpolateGreatCircle(ZRH, SIN, i / 10), p)).toBeLessThan(0.001);
    });
  });

  it("splits the distance proportionally", () => {
    const total = haversineKm(ZRH, JFK);
    const p = interpolateGreatCircle(ZRH, JFK, 0.3);
    expect(haversineKm(ZRH, p)).toBeCloseTo(total * 0.3, 3);
  });

  it("clamps fractions outside [0, 1]", () => {
    expect(interpolateGreatCircle(ZRH, JFK, -1)).toEqual(ZRH);
    expect(interpolateGreatCircle(ZRH, JFK, 2)).toEqual(JFK);
  });
});

describe("finalBearing and trackAtFraction", () => {
  it("ZRH → JFK arrives heading roughly south-west (great-circle curvature)", () => {
    const b = finalBearing(ZRH, JFK);
    expect(b).toBeGreaterThan(230);
    expect(b).toBeLessThan(260);
  });

  it("track at f = 0 is the initial bearing, at f = 1 the final bearing", () => {
    expect(trackAtFraction(ZRH, JFK, 0)).toBeCloseTo(initialBearing(ZRH, JFK), 6);
    expect(trackAtFraction(ZRH, JFK, 1)).toBeCloseTo(finalBearing(ZRH, JFK), 6);
  });

  it("track changes continuously along the route", () => {
    let previous = trackAtFraction(ZRH, JFK, 0);
    for (let i = 1; i <= 100; i++) {
      const t = trackAtFraction(ZRH, JFK, i / 100);
      expect(Math.abs(t - previous)).toBeLessThan(2);
      previous = t;
    }
  });

  it("is NaN for identical points", () => {
    expect(Number.isNaN(trackAtFraction(ZRH, ZRH, 0.5))).toBe(true);
    expect(Number.isNaN(finalBearing(ZRH, ZRH))).toBe(true);
  });
});

describe("destinationPoint", () => {
  it("inverts haversine + initial bearing (ZRH → JFK round trip within 1 km)", () => {
    const p = destinationPoint(ZRH, initialBearing(ZRH, JFK), haversineKm(ZRH, JFK));
    expect(haversineKm(p, JFK)).toBeLessThan(1);
  });

  it("travels due north along a meridian", () => {
    const p = destinationPoint({ lat: 0, lng: 10 }, 0, 111.195);
    expect(p.lat).toBeCloseTo(1, 3);
    expect(p.lng).toBeCloseTo(10, 6);
  });
});

describe("normalizeLng", () => {
  it.each([
    [0, 0],
    [190, -170],
    [-190, 170],
    [540, -180],
    [-180, -180],
    [179.5, 179.5],
  ])("normalizeLng(%d) = %d", (input, expected) => {
    expect(normalizeLng(input)).toBeCloseTo(expected, 9);
  });
});

describe("unwrapLongitudes", () => {
  const NRT: LatLng = { lat: 35.765, lng: 140.386 };
  const SFO: LatLng = { lat: 37.619, lng: -122.375 };

  it("keeps consecutive points of a trans-Pacific route within 180° (no date-line jump)", () => {
    const raw = greatCirclePoints(NRT, SFO, 64);
    expect(raw.some((p, i) => i > 0 && Math.abs(p.lng - raw[i - 1].lng) > 180)).toBe(true);
    const unwrapped = unwrapLongitudes(raw);
    unwrapped.forEach((p, i) => {
      if (i > 0) expect(Math.abs(p.lng - unwrapped[i - 1].lng)).toBeLessThan(180);
    });
    expect(unwrapped.at(-1)!.lng).toBeCloseTo(SFO.lng + 360, 6);
  });

  it("leaves routes that do not cross the antimeridian untouched", () => {
    const raw = greatCirclePoints(ZRH, JFK, 20);
    expect(unwrapLongitudes(raw)).toEqual(raw);
  });
});
