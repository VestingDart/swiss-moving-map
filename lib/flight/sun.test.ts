import { describe, it, expect } from "vitest";
import { antisolarPoint, daylightState, solarElevationDeg, subsolarPoint } from "./sun";

const unix = (iso: string): number => Date.parse(iso) / 1000;

describe("subsolarPoint", () => {
  it("is near the equator at the March equinox", () => {
    expect(Math.abs(subsolarPoint(unix("2026-03-20T14:46:00Z")).lat)).toBeLessThan(0.1);
  });

  it("is on the Tropic of Cancer at the June solstice", () => {
    expect(subsolarPoint(unix("2026-06-21T08:24:00Z")).lat).toBeCloseTo(23.44, 1);
  });

  it("is on the Tropic of Capricorn at the December solstice", () => {
    expect(subsolarPoint(unix("2026-12-21T20:50:00Z")).lat).toBeCloseTo(-23.44, 1);
  });

  it("is near the Greenwich meridian at 12:00 UTC (within the equation of time, ±4.5°)", () => {
    for (const day of ["2026-02-11", "2026-05-14", "2026-07-26", "2026-11-03"]) {
      expect(Math.abs(subsolarPoint(unix(`${day}T12:00:00Z`)).lng)).toBeLessThan(4.6);
    }
  });

  it("moves west by ~15° per hour", () => {
    const a = subsolarPoint(unix("2026-08-01T10:00:00Z")).lng;
    const b = subsolarPoint(unix("2026-08-01T11:00:00Z")).lng;
    expect(a - b).toBeCloseTo(15, 1);
  });
});

describe("solarElevationDeg", () => {
  const sun = subsolarPoint(unix("2026-06-21T12:00:00Z"));

  it("is 90° at the subsolar point and −90° at the antisolar point", () => {
    expect(solarElevationDeg(sun, sun)).toBeCloseTo(90, 6);
    expect(solarElevationDeg(antisolarPoint(sun), sun)).toBeCloseTo(-90, 6);
  });

  it("Zurich has the sun high at noon in June and below the horizon at midnight", () => {
    const zurich = { lat: 47.38, lng: 8.54 };
    expect(solarElevationDeg(zurich, subsolarPoint(unix("2026-06-21T11:30:00Z")))).toBeGreaterThan(60);
    expect(solarElevationDeg(zurich, subsolarPoint(unix("2026-06-21T23:30:00Z")))).toBeLessThan(-10);
  });

  it("has midnight sun north of the Arctic Circle at the June solstice", () => {
    const tromso = { lat: 69.65, lng: 18.96 };
    const midnight = subsolarPoint(unix("2026-06-21T22:40:00Z"));
    expect(solarElevationDeg(tromso, midnight)).toBeGreaterThan(0);
  });
});

describe("daylightState", () => {
  it.each([
    [30, "day"],
    [3, "golden"],
    [-5, "twilight"],
    [-20, "night"],
  ] as const)("%d° → %s", (elevation, state) => {
    expect(daylightState(elevation)).toBe(state);
  });
});
