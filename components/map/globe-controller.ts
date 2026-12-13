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
import type { Airport, Lang, LatLng } from "@/lib/flight/types";
import { useFlightStore, type FlightStoreState } from "@/lib/stores/flight-store";
import { subsolarPoint } from "@/lib/flight/sun";
import { haversineKm } from "@/lib/flight/route";
import { navLog } from "@/lib/flight/nav-log";
import type { FlightPlan } from "@/lib/flight/plan";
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
import {
  OBSTACLE_IMAGE,
  OBSTACLE_IMAGE_PX,
  PLACE_LAYERS,
  buildMapStyle,
  flownGradient,
  placeFilter,
  type MapVariant,
} from "./map-style";

export type MapLibreModule = typeof import("maplibre-gl");
export type GlobeVariant = MapVariant;

/**
 * Parts of the screen covered by the interface, as fractions of its width
 * (left, right) and height (top, bottom). The camera frames the flight in
 * the area that stays free; the globe itself may extend under the panels.
 */
export interface ViewInsets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export const NO_INSETS: ViewInsets = { top: 0, right: 0, bottom: 0, left: 0 };
const SIDES = ["top", "right", "bottom", "left"] as const;

/** A route to show while no flight is running, e.g. while planning one. */
export interface RoutePreview {
  origin: Airport;
  destination: Airport;
}

/** What the globe shows: the live flight, a planned route, or nothing. */
interface DisplayedRoute {
  key: string;
  origin: Airport;
  destination: Airport;
  live: boolean;
}

export interface GlobeOptions {
  lang: Lang;
  camera: CameraSetting;
  variant: GlobeVariant;
  interactive: boolean;
  insets: ViewInsets;
  preview: RoutePreview | null;
  onActiveModeChange?: (mode: CameraMode) => void;
  onReady?: () => void;
}

const TRANSITION_MS = 3200;
const USER_HOLD_MS = 25_000;
/** Re-render the day/night imagery at most this often, and only if the sun moved. */
const SUN_UPDATE_MS = 1000;
const SUN_STEP_DEG = 0.4;
/** Time constant for easing the framing when panels appear or disappear. */
const PADDING_EASE_MS = 600;
/** Label-free box around the aircraft and the airports, in px. */
const AIRCRAFT_OBSTACLE_PX = 64;
const AIRPORT_OBSTACLE_PX = 18;
const OBSTACLE_UPDATE_MS = 400;
const NEAR_AIRPORT_KM = 30;

let protocolRegistered = false;

/**
 * Works around a race in MapLibre's raster tile source (5.x): `loadTile()`
 * creates `tile.abortController`, then awaits `transformRequest()` before
 * passing the controller on. If the tile is aborted in that gap, `abortTile()`
 * deletes the controller and the image request is queued without one, which
 * throws inside MapLibre's image queue. Relighting the globe aborts tiles
 * often, so abort without deleting: a request that is already aborted is then
 * skipped by the queue as intended.
 */
function guardTileAborts(source: RasterTileSource | undefined): void {
  if (!source) return;
  source.abortTile = async (tile: { abortController?: AbortController }) => {
    tile.abortController?.abort();
  };
}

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

  private routeKey: string | null = null;
  private displayed: DisplayedRoute | null = null;
  /** What the camera is looking at ("idle", a preview or "live"); a change starts a transition. */
  private subject = "idle";
  private route: RouteGeometry | null = null;
  private lastProgress = -1;
  private markerVisible = false;

  private sun: { lng: number; lat: number; at: number } | null = null;
  private padding: ViewInsets = { ...NO_INSETS };
  private lastFrame = 0;
  private obstacles: { key: string; at: number } = { key: "", at: 0 };
  private nearAirport: string | null = null;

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
      element: createAircraftElement(options.variant),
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

    this.map.on("styleimagemissing", (event) => {
      if (event.id !== OBSTACLE_IMAGE || this.map.hasImage(OBSTACLE_IMAGE)) return;
      const size = OBSTACLE_IMAGE_PX;
      this.map.addImage(OBSTACLE_IMAGE, { width: size, height: size, data: new Uint8Array(size * size * 4) });
    });
    this.map.once("load", () => {
      this.loaded = true;
      guardTileAborts(this.map.getSource<RasterTileSource>("daynight"));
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

  setInsets(insets: ViewInsets): void {
    this.options.insets = { ...insets };
  }

  setPreview(preview: RoutePreview | null): void {
    this.options.preview = preview;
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
    this.displayed = this.displayedRoute(state);
    if (this.loaded) {
      this.syncRoute(this.displayed, state);
      this.updateRouteProgress(state);
      this.updateSun(state, now);
      this.updateObstacles(state, now);
    }
    this.updateAircraft(state);
    this.updatePadding(now);
    this.updateCamera(state, now);
    this.lastFrame = now;
  };

  private displayedRoute(state: FlightStoreState): DisplayedRoute | null {
    const { plan } = state;
    if (plan) {
      return {
        key: `live|${plan.origin.iata}|${plan.destination.iata}|${plan.timelineStartUnix}`,
        origin: plan.origin,
        destination: plan.destination,
        live: true,
      };
    }
    const preview = this.options.preview;
    if (preview && preview.origin.iata !== preview.destination.iata) {
      return {
        key: `preview|${preview.origin.iata}|${preview.destination.iata}`,
        origin: preview.origin,
        destination: preview.destination,
        live: false,
      };
    }
    return null;
  }

  private syncRoute(displayed: DisplayedRoute | null, state: FlightStoreState): void {
    const key = displayed?.key ?? null;
    if (key === this.routeKey) return;
    this.routeKey = key;
    this.lastProgress = -1;
    this.nearAirport = null;
    this.obstacles = { key: "", at: 0 };
    const routeSource = this.map.getSource<GeoJSONSource>("route");
    if (!displayed) {
      this.route = null;
      routeSource?.setData({ type: "FeatureCollection", features: [] });
      this.map.getSource<GeoJSONSource>("airports")?.setData({ type: "FeatureCollection", features: [] });
      this.hidePlaces([]);
      this.setFixes(null);
      return;
    }
    this.route = buildRouteGeometry(displayed.origin.position, displayed.destination.position, 256);
    routeSource?.setData({
      type: "Feature",
      properties: {},
      geometry: { type: "LineString", coordinates: this.route.coordinates },
    });
    this.setAirports(displayed, null);
    this.hidePlaces(
      [displayed.origin, displayed.destination].flatMap((a) => [a.city, ...Object.values(a.cityNames ?? {})]),
    );
    this.setFixes(displayed.live ? state.plan : null);
    // A new flight restarts the tour from its first view.
    this.tour = { stage: null, index: 0, stepStart: 0 };
  }

  /** Cockpit only: the navigation-log fixes along the live route. */
  private setFixes(plan: FlightPlan | null): void {
    if (this.options.variant !== "cockpit") return;
    const fixes = plan ? navLog(plan).filter((f) => f.kind !== "departure" && f.kind !== "arrival") : [];
    this.map.getSource<GeoJSONSource>("fixes")?.setData({
      type: "FeatureCollection",
      features: fixes.map((f) => ({
        type: "Feature" as const,
        properties: { name: f.name, kind: f.kind },
        geometry: { type: "Point" as const, coordinates: [f.position.lng, f.position.lat] },
      })),
    });
  }

  /** Hides place labels that repeat the airports' city names. */
  private hidePlaces(names: string[]): void {
    const filter = placeFilter([...new Set(names)]);
    for (const id of PLACE_LAYERS) {
      if (this.map.getLayer(id)) this.map.setFilter(id, filter);
    }
  }

  private updateRouteProgress(state: FlightStoreState): void {
    const progress = this.route && this.displayed?.live ? lineProgressAtKm(this.route, state.distanceFlownKm) : 0;
    if (Math.abs(progress - this.lastProgress) < 0.0001) return;
    this.lastProgress = progress;
    const { variant } = this.options;
    this.map.setPaintProperty("route-flown", "line-gradient", flownGradient(progress, "core", variant));
    this.map.setPaintProperty("route-flown-glow", "line-gradient", flownGradient(progress, "glow", variant));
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

  private setAirports(route: { origin: Airport; destination: Airport }, near: string | null): void {
    this.map.getSource<GeoJSONSource>("airports")?.setData({
      type: "FeatureCollection",
      features: [route.origin, route.destination].map((a, i) => ({
        type: "Feature" as const,
        properties: {
          code: a.iata,
          icao: a.icao,
          role: i === 0 ? "origin" : "destination",
          // While the aircraft stands on this airport, its label moves out from under the aircraft.
          near: a.iata === near ? 1 : 0,
          n: a.city,
          ...(a.cityNames ?? {}),
        },
        geometry: { type: "Point" as const, coordinates: [a.position.lng, a.position.lat] },
      })),
    });
  }

  /** Keeps labels clear of the aircraft and the two airport dots. */
  private updateObstacles(state: FlightStoreState, now: number): void {
    const route = this.displayed;
    const pos = route?.live ? state.currentPosition : null;
    const key = route ? `${route.key}|${pos ? `${pos.lat.toFixed(2)},${pos.lng.toFixed(2)}` : ""}` : "";
    if (key === this.obstacles.key || now - this.obstacles.at < OBSTACLE_UPDATE_MS) return;
    this.obstacles = { key, at: now };
    if (route && pos) {
      const near =
        haversineKm(pos, route.origin.position) < NEAR_AIRPORT_KM
          ? route.origin.iata
          : haversineKm(pos, route.destination.position) < NEAR_AIRPORT_KM
            ? route.destination.iata
            : null;
      if (near !== this.nearAirport) {
        this.nearAirport = near;
        this.setAirports(route, near);
      }
    }
    const point = (p: LatLng, px: number) => ({
      type: "Feature" as const,
      properties: { size: px / OBSTACLE_IMAGE_PX },
      geometry: { type: "Point" as const, coordinates: [p.lng, p.lat] },
    });
    const features = route
      ? [point(route.origin.position, AIRPORT_OBSTACLE_PX), point(route.destination.position, AIRPORT_OBSTACLE_PX)]
      : [];
    if (pos) features.unshift(point(pos, AIRCRAFT_OBSTACLE_PX));
    this.map.getSource<GeoJSONSource>("obstacles")?.setData({ type: "FeatureCollection", features });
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

  private screenSize(): { width: number; height: number } {
    const canvas = this.map.getCanvas();
    return { width: canvas.clientWidth || 1280, height: canvas.clientHeight || 720 };
  }

  /** Eases the framing towards the current insets, in px. */
  private updatePadding(now: number): void {
    const { width, height } = this.screenSize();
    const insets = this.options.insets;
    const target: ViewInsets = {
      top: insets.top * height,
      right: insets.right * width,
      bottom: insets.bottom * height,
      left: insets.left * width,
    };
    const dt = this.lastFrame ? Math.min(now - this.lastFrame, 100) : PADDING_EASE_MS * 10;
    const k = 1 - Math.exp(-dt / PADDING_EASE_MS);
    for (const side of SIDES) {
      const next = this.padding[side] + (target[side] - this.padding[side]) * k;
      this.padding[side] = Math.abs(next - target[side]) < 0.5 ? target[side] : next;
    }
  }

  /** The part of the screen left free by the interface. */
  private framedViewport(): { width: number; height: number } {
    const { width, height } = this.screenSize();
    const p = this.padding;
    return { width: Math.max(200, width - p.left - p.right), height: Math.max(200, height - p.top - p.bottom) };
  }

  private idlePose(now: number): CameraPose {
    const screen = this.screenSize();
    const minDim = Math.min(screen.width, screen.height);
    const center: LatLng = { lat: 24, lng: ((8.5 + now * 0.002 + 180) % 360) - 180 };
    return { center, zoom: zoomForGlobeRadius(0.4 * minDim, center.lat), bearing: 0, pitch: 0 };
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
    const live = state.plan !== null && state.currentPosition !== null && state.origin !== null && state.destination !== null;
    const preview = !live && this.displayed && !this.displayed.live ? this.displayed : null;
    const subject = live ? "live" : (preview?.key ?? "idle");
    if (subject !== this.subject) {
      this.subject = subject;
      this.activeMode = null;
      this.transition = { from: this.currentPose(), start: now, duration: TRANSITION_MS };
    }
    if (preview) {
      target = poseForMode("overview", {
        aircraft: preview.origin.position,
        headingDeg: 0,
        origin: preview.origin.position,
        destination: preview.destination.position,
        viewport: this.framedViewport(),
        screen: this.screenSize(),
        timeSec: now / 1000,
      });
    } else if (!live || !state.currentPosition || !state.origin || !state.destination) {
      target = this.idlePose(now);
    } else {
      const mode = this.desiredMode(state, now);
      if (mode !== this.activeMode) {
        if (this.activeMode !== null) this.transition = { from: this.currentPose(), start: now, duration: TRANSITION_MS };
        this.activeMode = mode;
        this.options.onActiveModeChange?.(mode);
      }
      target = poseForMode(mode, {
        aircraft: state.currentPosition,
        headingDeg: state.headingDeg,
        origin: state.origin.position,
        destination: state.destination.position,
        viewport: this.framedViewport(),
        screen: this.screenSize(),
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
      padding: { ...this.padding },
    });
  }
}
