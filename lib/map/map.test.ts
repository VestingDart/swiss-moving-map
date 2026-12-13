import { describe, expect, it } from "vitest";
import { buildRouteGeometry, lineProgressAtKm, mercatorY, nearestLongitude } from "./route-geometry";
import { TOUR, blendPose, lerpAngle, poseForMode, tourStage, zoomForGlobeRadius, type CameraContext } from "./camera";
import { JFK, NRT, SFO, ZRH } from "@/lib/flight/test/fixtures";

describe("route geometry", () => {
  it("unwraps longitudes across the date line", () => {
    const route = buildRouteGeometry(NRT.position, SFO.position, 64);
    const lngs = route.coordinates.map((c) => c[0]);
    for (let i = 1; i < lngs.length; i++) expect(Math.abs(lngs[i] - lngs[i - 1])).toBeLessThan(10);
    expect(lngs[lngs.length - 1]).toBeGreaterThan(180); // San Francisco at −122° becomes 238°
  });

  it("maps distance to projected line progress monotonically", () => {
    const route = buildRouteGeometry(ZRH.position, JFK.position);
    expect(lineProgressAtKm(route, 0)).toBe(0);
    expect(lineProgressAtKm(route, route.totalKm)).toBe(1);
    let prev = 0;
    for (let km = 100; km < route.totalKm; km += 250) {
      const p = lineProgressAtKm(route, km);
      expect(p).toBeGreaterThan(prev);
      prev = p;
    }
    // The route bulges north, where Mercator stretches distances: half the
    // kilometres are more than half of the projected length.
    expect(lineProgressAtKm(route, route.totalKm / 2)).toBeGreaterThan(0.5);
  });

  it("projects latitudes like Web Mercator", () => {
    expect(mercatorY(0)).toBeCloseTo(0.5, 10);
    expect(mercatorY(85.051129)).toBeCloseTo(0, 5);
  });

  it("keeps longitudes next to a reference", () => {
    expect(nearestLongitude(-170, 175)).toBe(190);
    expect(nearestLongitude(170, -175)).toBe(-190);
    expect(nearestLongitude(8, 10)).toBe(8);
  });
});

describe("camera", () => {
  const ctx: CameraContext = {
    aircraft: { lat: 52, lng: -20 },
    headingDeg: 285,
    origin: ZRH.position,
    destination: JFK.position,
    viewport: { width: 1600, height: 900 },
    timeSec: 0,
  };

  it("solves MapLibre's globe radius for the zoom", () => {
    expect(zoomForGlobeRadius(512 / (2 * Math.PI), 0)).toBeCloseTo(0, 10);
    expect(zoomForGlobeRadius(1024 / (2 * Math.PI), 0)).toBeCloseTo(1, 10);
  });

  it("frames the whole route in the overview", () => {
    const pose = poseForMode("overview", ctx);
    expect(pose.zoom).toBeGreaterThan(1);
    expect(pose.zoom).toBeLessThan(4);
    expect(pose.pitch).toBe(0);
  });

  it("looks along the track in follow and horizon views", () => {
    expect(poseForMode("follow", ctx).bearing).toBe(285);
    const horizon = poseForMode("horizon", ctx);
    expect(horizon.pitch).toBeGreaterThan(60);
    expect(horizon.center.lng).toBeLessThan(ctx.aircraft.lng); // ahead = further west
  });

  it("has a tour for every stage", () => {
    expect(tourStage("CRUISE", false)).toBe("cruise");
    expect(tourStage("CRUISE", true)).toBe("arrived");
    expect(tourStage("TAXI_OUT", false)).toBe("boarding");
    for (const steps of Object.values(TOUR)) expect(steps.length).toBeGreaterThan(1);
  });

  it("interpolates angles the short way", () => {
    expect(lerpAngle(350, 10, 0.5)).toBeCloseTo(0, 10);
    expect(lerpAngle(10, 350, 0.25)).toBeCloseTo(5, 10);
  });

  it("blends poses with a hop for distant targets", () => {
    const a = poseForMode("local", ctx);
    const b = { ...a, center: JFK.position };
    expect(blendPose(a, b, 0).center.lat).toBeCloseTo(a.center.lat, 6);
    expect(blendPose(a, b, 1).center.lat).toBeCloseTo(JFK.position.lat, 6);
    expect(blendPose(a, b, 0.5).zoom).toBeLessThan(a.zoom - 1);
  });
});
