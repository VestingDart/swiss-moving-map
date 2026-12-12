// Imperative heart of the moving map. Owns the MapLibre instance and, once
// per animation frame, reads the shared flight state (read-only) to move the
// aircraft, extend the flown route, relight the day/night imagery and steer
// the camera through the automatic tour.

import type {
  GeoJSONSource,
  Map as MapLibreMap,
  Marker,
  RasterTileSource,
} from "maplibre-gl";
import type { Lang, LatLng } from "@/lib/flight/types";
import type { FlightPlan } from "@/lib/flight/plan";
import { useFlightStore, type FlightStoreState } from "@/lib/stores/flight-store";
import { subsolarPoint } from "@/lib/flight/sun";
import {
  TOUR,
  blendPose,
  easeInOutCubic,
  poseForMode,
  tourStage,
  zoomForGlobeRadius,
  type CameraMode,
  type CameraPose,
  type CameraSetting,
  type TourStage,
} from "@/lib/map/camera";
import { buildRouteGeometry, lineProgressAtKm, type RouteGeometry } from "@/lib/map/route-geometry";
import { createAircraftElement } from "./aircraft-marker";
import { DAY_NIGHT_PROTOCOL, dayNightProtocol, dayNightTileUrl } from "./day-night-protocol";
import { buildMapStyle, flownGradient } from "./map-style";

export type MapLibreModule = typeof import("maplibre-gl");
export type GlobeVariant = "cabin" | "crew" | "cockpit";

export interface GlobeOptions {
  lang: Lang;
  camera: CameraSetting;
  variant: GlobeVariant;
  interactive: boolean;
  onActiveModeChange?: (mode: CameraMode) => void;
  onReady?: () => void;
}

const TRANSITION_MS = 3200;
const USER_HOLD_MS = 25_000;
/** Re-render the day/night imagery at most this often, and only if the sun moved. */
const SUN_UPDATE_MS = 1000;
const SUN_STEP_DEG = 0.4;

let protocolRegistered = false;

export class GlobeController {
  private readonly map: MapLibreMap;
  private readonly marker: Marker;
  private readonly options: GlobeOptions;
  private readonly resizeObserver: ResizeObserver;
  private frame = 0;
  private loaded = false;
  private destroyed = false;

  private activeMode: CameraMode | null = null;
  private tour: { stage: TourStage | null; index: number; stepStart: number } = { stage: null, index: 0, stepStart: 0 };
  private transition: { from: CameraPose; start: number; duration: number } | null = null;
  private userHoldUntil = 0;
  private wasHeld = false;

  private planKey: string | null = null;
  private route: RouteGeometry | null = null;
  private lastProgress = -1;
  private markerVisible = false;

  private sun: { lng: number; lat: number; at: number } | null = null;

  constructor(lib: MapLibreModule, container: HTMLElement, options: GlobeOptions) {
    this.options = { ...options };
    if (!protocolRegistered) {
      lib.addProtocol(DAY_NIGHT_PROTOCOL, dayNightProtocol);
      protocolRegistered = true;
    }

    const sun = subsolarPoint(Date.now() / 1000);
    this.map = new lib.Map({
      container,
      style: buildMapStyle({ lang: options.lang, sunLng: sun.lng, sunLat: sun.lat, variant: options.variant }),
      center: [8.55, 30],
      zoom: 1.4,
      attributionControl: false,
      interactive: options.interactive,
      maxPitch: 80,
      fadeDuration: 250,
      pixelRatio: Math.min(window.devicePixelRatio || 1, 2),
      canvasContextAttributes: { antialias: true },
    });
    this.sun = { lng: sun.lng, lat: sun.lat, at: performance.now() };

    this.marker = new lib.Marker({
      element: createAircraftElement(),
      rotationAlignment: "map",
      pitchAlignment: "viewport",
    }).setLngLat([0, 0]);

    // Any camera movement the user starts pauses the director for a while.
    const hold = (event: { originalEvent?: unknown }) => {
      if (event.originalEvent) this.userHoldUntil = performance.now() + USER_HOLD_MS;
    };
    this.map.on("movestart", hold);
    this.map.on("rotatestart", hold);
    this.map.on("pitchstart", hold);

    this.map.once("load", () => {
      this.loaded = true;
    });
    this.map.once("idle", () => {
      container.dataset.ready = "true";
      this.options.onReady?.();
    });

    const hook = (window.swissMovingMap ??= {} as NonNullable<Window["swissMovingMap"]>);
    hook.maps = [...(hook.maps ?? []), this.map];

    this.resizeObserver = new ResizeObserver(() => this.map.resize());
    this.resizeObserver.observe(container);

    this.frame = requestAnimationFrame(this.tick);
  }

  setLang(lang: Lang): void {
    if (lang === this.options.lang) return;
    this.options.lang = lang;
    this.map.setGlobalStateProperty("lang", lang);
  }

  setCamera(setting: CameraSetting): void {
    if (setting === this.options.camera) return;
    this.options.camera = setting;
    this.userHoldUntil = 0;
    if (setting === "auto") this.tour = { stage: null, index: 0, stepStart: 0 };
  }

  destroy(): void {
    this.destroyed = true;
    cancelAnimationFrame(this.frame);
    this.resizeObserver.disconnect();
    this.marker.remove();
    const hook = window.swissMovingMap;
    if (hook?.maps) hook.maps = hook.maps.filter((m) => m !== this.map);
    this.map.remove();
  }

  // ── Frame loop ────────────────────────────────────────────────────────────

  private tick = (now: number) => {
    if (this.destroyed) return;
    this.frame = requestAnimationFrame(this.tick);
    const state = useFlightStore.getState();
    if (this.loaded) {
      this.syncPlan(state.plan);
      this.updateRouteProgress(state);
      this.updateSun(state, now);
    }
    this.updateAircraft(state);
    this.updateCamera(state, now);
  };

  private syncPlan(plan: FlightPlan | null): void {
    const key = plan ? `${plan.origin.iata}|${plan.destination.iata}|${plan.timelineStartUnix}` : null;
    if (key === this.planKey) return;
    this.planKey = key;
    this.lastProgress = -1;
    const routeSource = this.map.getSource<GeoJSONSource>("route");
    const airportSource = this.map.getSource<GeoJSONSource>("airports");
    if (!plan) {
      this.route = null;
      routeSource?.setData({ type: "FeatureCollection", features: [] });
      airportSource?.setData({ type: "FeatureCollection", features: [] });
      return;
    }
    this.route = buildRouteGeometry(plan.origin.position, plan.destination.position, 256);
    routeSource?.setData({
      type: "Feature",
      properties: {},
      geometry: { type: "LineString", coordinates: this.route.coordinates },
    });
    airportSource?.setData({
      type: "FeatureCollection",
      features: [plan.origin, plan.destination].map((a, i) => ({
        type: "Feature" as const,
        properties: {
          code: a.iata,
          role: i === 0 ? "origin" : "destination",
          n: a.city,
          ...(a.cityNames ?? {}),
        },
        geometry: { type: "Point" as const, coordinates: [a.position.lng, a.position.lat] },
      })),
    });
    // A new flight restarts the tour from its first view.
    this.tour = { stage: null, index: 0, stepStart: 0 };
  }

  private updateRouteProgress(state: FlightStoreState): void {
    const progress = this.route ? lineProgressAtKm(this.route, state.distanceFlownKm) : 0;
    if (Math.abs(progress - this.lastProgress) < 0.0001) return;
    this.lastProgress = progress;
    this.map.setPaintProperty("route-flown", "line-gradient", flownGradient(progress, "core"));
    this.map.setPaintProperty("route-flown-glow", "line-gradient", flownGradient(progress, "glow"));
  }

  private updateSun(state: FlightStoreState, now: number): void {
    const unix = state.simTimeUnix ?? Date.now() / 1000;
    const sun = subsolarPoint(unix);
    if (this.sun) {
      const moved = Math.abs(sun.lng - this.sun.lng) % 360;
      const delta = Math.max(Math.min(moved, 360 - moved), Math.abs(sun.lat - this.sun.lat));
      if (delta < SUN_STEP_DEG || now - this.sun.at < SUN_UPDATE_MS) return;
    }
    this.sun = { lng: sun.lng, lat: sun.lat, at: now };
    this.map.getSource<RasterTileSource>("daynight")?.setTiles([dayNightTileUrl(sun.lng, sun.lat)]);
  }

  private updateAircraft(state: FlightStoreState): void {
    const pos = state.currentPosition;
    const visible = pos !== null && state.plan !== null;
    if (visible && pos) {
      this.marker.setLngLat([pos.lng, pos.lat]).setRotation(state.headingDeg);
      if (!this.markerVisible) this.marker.addTo(this.map);
    } else if (this.markerVisible) {
      this.marker.remove();
    }
    this.markerVisible = visible;
  }

  // ── Camera director ───────────────────────────────────────────────────────

  private currentPose(): CameraPose {
    const c = this.map.getCenter();
    return {
      center: { lat: c.lat, lng: c.lng },
      zoom: this.map.getZoom(),
      bearing: this.map.getBearing(),
      pitch: this.map.getPitch(),
    };
  }

  private desiredMode(state: FlightStoreState, now: number): CameraMode {
    if (this.options.camera !== "auto") return this.options.camera;
    const stage = tourStage(state.phase, state.status === "arrived");
    const steps = TOUR[stage];
    if (stage !== this.tour.stage) {
      this.tour = { stage, index: 0, stepStart: now };
    } else if (now - this.tour.stepStart > steps[this.tour.index].seconds * 1000) {
      this.tour = { stage, index: (this.tour.index + 1) % steps.length, stepStart: now };
    }
    return steps[this.tour.index].mode;
  }

  private idlePose(now: number): CameraPose {
    const canvas = this.map.getCanvas();
    const minDim = Math.min(canvas.clientWidth, canvas.clientHeight) || 800;
    const center: LatLng = { lat: 28, lng: ((8.5 + now * 0.002 + 180) % 360) - 180 };
    return { center, zoom: zoomForGlobeRadius(0.36 * minDim, center.lat), bearing: 0, pitch: 0 };
  }

  private updateCamera(state: FlightStoreState, now: number): void {
    const held = now < this.userHoldUntil;
    if (held) {
      this.wasHeld = true;
      return;
    }
    if (this.wasHeld) {
      // Glide back from wherever the user left the camera.
      this.wasHeld = false;
      this.transition = { from: this.currentPose(), start: now, duration: TRANSITION_MS };
    }

    let target: CameraPose;
    if (!state.plan || !state.currentPosition || !state.origin || !state.destination) {
      if (this.activeMode !== null) {
        this.activeMode = null;
        this.transition = { from: this.currentPose(), start: now, duration: TRANSITION_MS };
      }
      target = this.idlePose(now);
    } else {
      const mode = this.desiredMode(state, now);
      if (mode !== this.activeMode) {
        this.transition = { from: this.currentPose(), start: now, duration: this.activeMode === null ? 1800 : TRANSITION_MS };
        this.activeMode = mode;
        this.options.onActiveModeChange?.(mode);
      }
      const canvas = this.map.getCanvas();
      target = poseForMode(mode, {
        aircraft: state.currentPosition,
        headingDeg: state.headingDeg,
        origin: state.origin.position,
        destination: state.destination.position,
        viewport: { width: canvas.clientWidth || 1280, height: canvas.clientHeight || 720 },
        timeSec: now / 1000,
      });
    }

    let pose = target;
    if (this.transition) {
      const t = (now - this.transition.start) / this.transition.duration;
      if (t >= 1) this.transition = null;
      else pose = blendPose(this.transition.from, target, easeInOutCubic(Math.max(0, t)));
    }
    this.map.jumpTo({
      center: [pose.center.lng, pose.center.lat],
      zoom: pose.zoom,
      bearing: pose.bearing,
      pitch: pose.pitch,
    });
  }
}
