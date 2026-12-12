// Camera director for the moving map: where the camera should be for each
// view mode, which modes the automatic tour cycles through in each flight
// phase, and smooth transitions between two camera poses. Pure math — the
// map component applies the result with `map.jumpTo` once per frame.

import type { FlightPhase, LatLng } from "@/lib/flight/types";
import { centralAngleRad, destinationPoint, haversineKm, interpolateGreatCircle } from "@/lib/flight/route";

export type CameraMode = "overview" | "globe" | "follow" | "horizon" | "local" | "destination";
export type CameraSetting = "auto" | CameraMode;

export const CAMERA_MODES: readonly CameraMode[] = ["overview", "globe", "follow", "horizon", "local", "destination"];

export interface CameraPose {
  center: LatLng;
  zoom: number;
  bearing: number;
  pitch: number;
}

export interface CameraContext {
  aircraft: LatLng;
  headingDeg: number;
  origin: LatLng;
  destination: LatLng;
  /** The area the flight should be framed in: the screen minus the interface around it. */
  viewport: { width: number; height: number };
  /** The whole screen. Sizes views where the globe may extend under the interface. Defaults to `viewport`. */
  screen?: { width: number; height: number };
  /** Wall-clock seconds, for slow ambient motion such as an orbit. */
  timeSec: number;
}

/** MapLibre's globe radius in px is 512·2^z / (2π cos φ); solve for the zoom. */
export function zoomForGlobeRadius(radiusPx: number, centerLatDeg: number): number {
  const cosLat = Math.max(0.05, Math.cos((centerLatDeg * Math.PI) / 180));
  return Math.log2((radiusPx * 2 * Math.PI * cosLat) / 512);
}

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));

/** Camera pose for one view mode. */
export function poseForMode(mode: CameraMode, ctx: CameraContext): CameraPose {
  const minDim = Math.max(200, Math.min(ctx.viewport.width, ctx.viewport.height));
  const screen = ctx.screen ?? ctx.viewport;
  const screenMin = Math.max(minDim, Math.min(screen.width, screen.height));
  const { aircraft, headingDeg } = ctx;
  switch (mode) {
    case "overview": {
      const center = interpolateGreatCircle(ctx.origin, ctx.destination, 0.5);
      const halfAngle = centralAngleRad(ctx.origin, ctx.destination) / 2 + 0.06;
      const radius = (0.34 * minDim) / Math.sin(Math.min(halfAngle, Math.PI / 2));
      const zoom = clamp(zoomForGlobeRadius(radius, center.lat), zoomForGlobeRadius(0.36 * screenMin, center.lat), 6.4);
      return { center, zoom, bearing: 0, pitch: 0 };
    }
    case "globe": {
      const center = { lat: clamp(aircraft.lat, -35, 35), lng: aircraft.lng };
      return { center, zoom: zoomForGlobeRadius(0.4 * screenMin, center.lat), bearing: 0, pitch: 0 };
    }
    case "follow":
      return { center: aircraft, zoom: 5.4, bearing: headingDeg, pitch: 52 };
    case "horizon":
      return { center: destinationPoint(aircraft, headingDeg, 140), zoom: 5.9, bearing: headingDeg, pitch: 76 };
    case "local":
      return { center: aircraft, zoom: 6.1, bearing: 0, pitch: 0 };
    case "destination":
      return {
        center: ctx.destination,
        zoom: 5.7,
        bearing: (ctx.timeSec * 1.5) % 360,
        pitch: 38,
      };
  }
}

export interface TourStep {
  mode: CameraMode;
  seconds: number;
}

export type TourStage = "boarding" | "departure" | "cruise" | "arrival" | "arrived";

export function tourStage(phase: FlightPhase, arrived: boolean): TourStage {
  if (arrived) return "arrived";
  switch (phase) {
    case "AT_GATE":
    case "TAXI_OUT":
      return "boarding";
    case "TAKEOFF":
    case "CLIMB":
      return "departure";
    case "CRUISE":
      return "cruise";
    case "DESCENT":
    case "APPROACH":
    case "LANDING":
      return "arrival";
    case "TAXI_IN":
      return "arrived";
  }
}

/** The automatic tour: which views to show, and for how long, in each stage of the flight. */
export const TOUR: Record<TourStage, TourStep[]> = {
  boarding: [
    { mode: "overview", seconds: 18 },
    { mode: "destination", seconds: 12 },
    { mode: "globe", seconds: 12 },
  ],
  departure: [
    { mode: "follow", seconds: 18 },
    { mode: "horizon", seconds: 14 },
    { mode: "overview", seconds: 14 },
  ],
  cruise: [
    { mode: "overview", seconds: 16 },
    { mode: "follow", seconds: 16 },
    { mode: "globe", seconds: 14 },
    { mode: "horizon", seconds: 14 },
    { mode: "local", seconds: 12 },
    { mode: "destination", seconds: 10 },
  ],
  arrival: [
    { mode: "follow", seconds: 16 },
    { mode: "local", seconds: 14 },
    { mode: "destination", seconds: 12 },
    { mode: "overview", seconds: 10 },
  ],
  arrived: [
    { mode: "destination", seconds: 20 },
    { mode: "overview", seconds: 12 },
  ],
};

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** Shortest-way interpolation of angles in degrees, result in [0, 360). */
export function lerpAngle(a: number, b: number, t: number): number {
  const delta = ((((b - a) % 360) + 540) % 360) - 180;
  return (((a + delta * t) % 360) + 360) % 360;
}

export const easeInOutCubic = (t: number): number =>
  t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;

/**
 * Blends two poses. Far-apart centres get a "hop": the camera pulls out
 * mid-way, like a film cut on a globe, instead of skimming the surface.
 */
export function blendPose(from: CameraPose, to: CameraPose, t: number): CameraPose {
  const e = clamp(t, 0, 1);
  const distanceKm = haversineKm(from.center, to.center);
  const hop = clamp(Math.log2(Math.max(distanceKm, 1) / 800), 0, 3);
  const arc = 4 * e * (1 - e);
  const center = distanceKm < 0.01 ? to.center : interpolateGreatCircle(from.center, to.center, e);
  return {
    center,
    zoom: lerp(from.zoom, to.zoom, e) - hop * arc,
    bearing: lerpAngle(from.bearing, to.bearing, e),
    pitch: lerp(from.pitch, to.pitch, e) * (1 - Math.min(1, hop / 2) * arc),
  };
}
