// The offline globe style: NASA day/night imagery underneath, Natural Earth
// vectors and multilingual labels on top. No tile server, no API key, no
// glyph server — labels are drawn locally from the app's own fonts.

import type {
  ExpressionSpecification,
  LayerSpecification,
  StyleSpecification,
} from "maplibre-gl";
import type { Lang } from "@/lib/flight/types";
import { DAY_NIGHT_MAX_ZOOM, DAY_NIGHT_TILE_SIZE, dayNightTileUrl } from "./day-night-protocol";

/** Font families registered in app/globals.css (MapLibre sniffs the weight from the name). */
export const MAP_FONTS = {
  regular: ["Map Sans Regular"],
  medium: ["Map Sans Medium"],
  bold: ["Map Sans Bold"],
  italic: ["Map Sans Italic"],
};

export const ACCENT = "#e5202e";

/** Transparent square used to keep labels clear of the aircraft and airports. */
export const OBSTACLE_IMAGE = "obstacle";
export const OBSTACLE_IMAGE_PX = 32;

const EMPTY_FC = { type: "FeatureCollection" as const, features: [] };

/** Label text in the current display language, falling back to English. */
const NAME: ExpressionSpecification = ["coalesce", ["get", ["global-state", "lang"]], ["get", "n"]];

export interface MapStyleOptions {
  lang: Lang;
  sunLng: number;
  sunLat: number;
  /** Cockpit view: no decorative labels, stronger linework. */
  variant: "cabin" | "crew" | "cockpit";
}

export function buildMapStyle({ lang, sunLng, sunLat, variant }: MapStyleOptions): StyleSpecification {
  const labels = variant !== "cockpit";
  const layers: LayerSpecification[] = [
    {
      id: "background",
      type: "background",
      paint: { "background-color": "#061226" },
    },
    {
      id: "daynight",
      type: "raster",
      source: "daynight",
      paint: { "raster-fade-duration": 0, "raster-resampling": "linear" },
    },
    {
      id: "lakes-fill",
      type: "fill",
      source: "lakes",
      minzoom: 4,
      paint: {
        "fill-color": "#0c2450",
        "fill-opacity": ["interpolate", ["linear"], ["zoom"], 4, 0, 5.5, 0.85],
      },
    },
    {
      id: "graticule",
      type: "line",
      source: "graticule",
      paint: {
        "line-color": "#9cc4ff",
        "line-opacity": ["interpolate", ["linear"], ["zoom"], 1, 0.1, 4, 0.06, 6, 0],
        "line-width": 0.6,
      },
    },
    {
      id: "coastline",
      type: "line",
      source: "land",
      paint: {
        "line-color": "#cfe3ff",
        "line-opacity": ["interpolate", ["linear"], ["zoom"], 1, 0.16, 4, 0.28, 7, 0.45],
        "line-width": ["interpolate", ["linear"], ["zoom"], 1, 0.4, 5, 0.8, 8, 1.4],
      },
    },
    {
      id: "lakes-line",
      type: "line",
      source: "lakes",
      minzoom: 4,
      paint: {
        "line-color": "#9fc3ff",
        "line-opacity": ["interpolate", ["linear"], ["zoom"], 4, 0, 6, 0.35],
        "line-width": 0.7,
      },
    },
    {
      id: "boundaries",
      type: "line",
      source: "boundaries",
      paint: {
        "line-color": "#ffffff",
        "line-opacity": ["interpolate", ["linear"], ["zoom"], 1, 0.22, 4, 0.38, 7, 0.5],
        "line-width": ["interpolate", ["linear"], ["zoom"], 1, 0.5, 5, 0.9, 8, 1.4],
        "line-dasharray": [3, 2],
      },
    },
    // ── Route ────────────────────────────────────────────────────────────────
    {
      id: "route-remaining",
      type: "line",
      source: "route",
      layout: { "line-cap": "round", "line-join": "round" },
      paint: {
        "line-color": "#ffffff",
        "line-opacity": 0.75,
        "line-width": ["interpolate", ["linear"], ["zoom"], 1, 1.4, 6, 2.4],
        "line-dasharray": [1.5, 2],
      },
    },
    {
      id: "route-flown-glow",
      type: "line",
      source: "route",
      layout: { "line-cap": "round", "line-join": "round" },
      paint: {
        "line-width": ["interpolate", ["linear"], ["zoom"], 1, 8, 6, 14],
        "line-blur": 6,
        "line-gradient": flownGradient(0, "glow"),
      },
    },
    {
      id: "route-flown",
      type: "line",
      source: "route",
      layout: { "line-cap": "round", "line-join": "round" },
      paint: {
        "line-width": ["interpolate", ["linear"], ["zoom"], 1, 2.6, 6, 4],
        "line-gradient": flownGradient(0, "core"),
      },
    },
  ];

  if (labels) {
    layers.push(
      {
        id: "label-ocean",
        type: "symbol",
        source: "labels",
        filter: ["all", ["any", ["==", ["get", "k"], "ocean"], ["==", ["get", "k"], "sea"]], ["<=", ["get", "z"], ["+", ["zoom"], 1.5]]],
        layout: {
          "text-field": NAME,
          "text-font": MAP_FONTS.italic,
          "text-size": ["interpolate", ["linear"], ["zoom"], 1, ["match", ["get", "k"], "ocean", 13, 10], 5, ["match", ["get", "k"], "ocean", 18, 13]],
          "text-letter-spacing": ["match", ["get", "k"], "ocean", 0.35, 0.15],
          "text-max-width": 7,
          "symbol-sort-key": ["get", "r"],
          "text-transform": ["match", ["get", "k"], "ocean", "uppercase", "none"],
        },
        paint: {
          "text-color": "#a9c8ff",
          "text-opacity": 0.78,
          "text-halo-color": "rgba(3, 10, 30, 0.6)",
          "text-halo-width": 1,
        },
      },
      {
        id: "label-range",
        type: "symbol",
        source: "labels",
        filter: ["all", ["any", ["==", ["get", "k"], "range"], ["==", ["get", "k"], "region"]], ["<=", ["get", "z"], ["+", ["zoom"], 1]]],
        layout: {
          "text-field": NAME,
          "text-font": MAP_FONTS.medium,
          "text-size": ["interpolate", ["linear"], ["zoom"], 2, 10, 6, 13],
          "text-letter-spacing": 0.25,
          "text-transform": "uppercase",
          "text-max-width": 8,
          "symbol-sort-key": ["get", "r"],
        },
        paint: {
          "text-color": "#f1dfb6",
          "text-opacity": 0.6,
          "text-halo-color": "rgba(20, 14, 4, 0.55)",
          "text-halo-width": 1,
        },
      },
      {
        id: "label-country",
        type: "symbol",
        source: "labels",
        filter: ["all", ["==", ["get", "k"], "country"], ["<=", ["get", "z"], ["+", ["zoom"], 1.2]]],
        layout: {
          "text-field": NAME,
          "text-font": MAP_FONTS.bold,
          "text-size": ["interpolate", ["linear"], ["zoom"], 1, 9, 3, 11, 6, 15],
          "text-letter-spacing": 0.18,
          "text-transform": "uppercase",
          "text-max-width": 8,
          "symbol-sort-key": ["get", "r"],
        },
        paint: {
          "text-color": "#ffffff",
          "text-opacity": 0.82,
          "text-halo-color": "rgba(0, 0, 0, 0.55)",
          "text-halo-width": 1.2,
        },
      },
      {
        id: "label-peak",
        type: "symbol",
        source: "labels",
        minzoom: 5,
        filter: ["all", ["==", ["get", "k"], "peak"], ["<=", ["get", "r"], ["-", ["zoom"], 0.5]]],
        layout: {
          "text-field": ["format", "▲ ", { "font-scale": 0.8 }, NAME, {}, "\n", {}, ["concat", ["to-string", ["get", "ele"]], " m"], { "font-scale": 0.8 }],
          "text-font": MAP_FONTS.medium,
          "text-size": 11,
          "text-max-width": 9,
          "symbol-sort-key": ["get", "r"],
        },
        paint: {
          "text-color": "#ffe8c2",
          "text-opacity": 0.85,
          "text-halo-color": "rgba(20, 12, 0, 0.7)",
          "text-halo-width": 1.2,
        },
      },
      {
        id: "place-dot",
        type: "circle",
        source: "places",
        filter: ["<=", ["get", "z"], ["+", ["zoom"], 0.8]],
        paint: {
          "circle-radius": ["interpolate", ["linear"], ["zoom"], 2, ["case", ["==", ["get", "cap"], 1], 2.4, 1.6], 7, ["case", ["==", ["get", "cap"], 1], 4, 3]],
          "circle-color": "#ffffff",
          "circle-opacity": 0.9,
          "circle-stroke-color": "rgba(0, 0, 0, 0.6)",
          "circle-stroke-width": 1,
        },
      },
      {
        id: "place-label",
        type: "symbol",
        source: "places",
        filter: ["<=", ["get", "z"], ["+", ["zoom"], 0.8]],
        layout: {
          "text-field": NAME,
          "text-font": ["case", ["==", ["get", "cap"], 1], ["literal", MAP_FONTS.bold], ["literal", MAP_FONTS.medium]],
          "text-size": ["interpolate", ["linear"], ["zoom"], 2, ["case", ["==", ["get", "cap"], 1], 11, 10], 7, ["case", ["==", ["get", "cap"], 1], 15, 13]],
          "text-variable-anchor": ["left", "right", "top", "bottom"],
          "text-radial-offset": 0.55,
          "text-justify": "auto",
          "text-max-width": 8,
          "symbol-sort-key": ["-", ["get", "z"]],
        },
        paint: {
          "text-color": "#ffffff",
          "text-halo-color": "rgba(0, 0, 0, 0.75)",
          "text-halo-width": 1.3,
          "text-halo-blur": 0.5,
        },
      },
    );
  }

  layers.push(
    {
      id: "airport-halo",
      type: "circle",
      source: "airports",
      paint: {
        "circle-radius": ["interpolate", ["linear"], ["zoom"], 1, 7, 6, 12],
        "circle-color": ACCENT,
        "circle-opacity": 0.25,
        "circle-blur": 0.4,
      },
    },
    {
      id: "airport-dot",
      type: "circle",
      source: "airports",
      paint: {
        "circle-radius": ["interpolate", ["linear"], ["zoom"], 1, 3.5, 6, 5.5],
        "circle-color": "#ffffff",
        "circle-stroke-color": ACCENT,
        "circle-stroke-width": 2,
      },
    },
    {
      id: "airport-label",
      type: "symbol",
      source: "airports",
      layout: {
        "text-field": [
          "format",
          NAME,
          { "font-scale": 1 },
          "\n",
          {},
          ["get", "code"],
          { "font-scale": 0.75, "text-font": ["literal", MAP_FONTS.medium] },
        ],
        "text-font": MAP_FONTS.bold,
        "text-size": ["interpolate", ["linear"], ["zoom"], 1, 12, 6, 16],
        "text-variable-anchor": ["top", "bottom", "left", "right"],
        "text-radial-offset": ["case", ["==", ["get", "near"], 1], 2.4, 1.1],
        "text-allow-overlap": true,
        "text-ignore-placement": false,
      },
      paint: {
        "text-color": "#ffffff",
        "text-halo-color": "rgba(0, 0, 0, 0.8)",
        "text-halo-width": 1.5,
      },
    },
  );

  // Invisible boxes around the aircraft and the two airports. This layer is
  // on top, so it is placed first and the labels below give way to it.
  layers.push({
    id: "obstacles",
    type: "symbol",
    source: "obstacles",
    layout: {
      "icon-image": OBSTACLE_IMAGE,
      "icon-size": ["get", "size"],
      "icon-allow-overlap": true,
      "icon-ignore-placement": false,
      "icon-padding": 0,
    },
    paint: { "icon-opacity": 0 },
  });

  return {
    version: 8,
    name: "Swiss Inflight Display – offline globe",
    projection: { type: "globe" },
    state: { lang: { default: lang } },
    sky: {
      "atmosphere-blend": ["interpolate", ["linear"], ["zoom"], 0, 0.55, 4, 0.45, 7, 0],
    },
    sources: {
      daynight: {
        type: "raster",
        tiles: [dayNightTileUrl(sunLng, sunLat)],
        tileSize: DAY_NIGHT_TILE_SIZE,
        maxzoom: DAY_NIGHT_MAX_ZOOM,
        attribution: "NASA Visible Earth / Earth Observatory",
      },
      land: { type: "geojson", data: "/geo/land.json", attribution: "Natural Earth" },
      lakes: { type: "geojson", data: "/geo/lakes.json" },
      boundaries: { type: "geojson", data: "/geo/boundaries.json" },
      places: { type: "geojson", data: "/geo/places.json" },
      labels: { type: "geojson", data: "/geo/labels.json" },
      graticule: { type: "geojson", data: graticule(15) },
      route: { type: "geojson", data: EMPTY_FC, lineMetrics: true },
      airports: { type: "geojson", data: EMPTY_FC },
      obstacles: { type: "geojson", data: EMPTY_FC },
    },
    layers,
  };
}

/**
 * Gradient for the flown part of the route: solid up to `progress` (as a
 * fraction of the line's projected length), transparent after it.
 */
export function flownGradient(progress: number, kind: "core" | "glow"): ExpressionSpecification {
  const p = Math.min(Math.max(progress, 0), 1);
  const start = kind === "core" ? "#ff6b6b" : "rgba(229, 32, 46, 0.35)";
  const end = kind === "core" ? ACCENT : "rgba(229, 32, 46, 0.55)";
  const clear = "rgba(229, 32, 46, 0)";
  if (p <= 0.0005) return ["interpolate", ["linear"], ["line-progress"], 0, clear, 1, clear];
  if (p >= 0.9995) return ["interpolate", ["linear"], ["line-progress"], 0, start, 1, end];
  return ["interpolate", ["linear"], ["line-progress"], 0, start, p, end, Math.min(1, p + 0.0005), clear, 1, clear];
}

/** Meridians and parallels every `step` degrees, as a GeoJSON FeatureCollection. */
export function graticule(step: number) {
  const features: { type: "Feature"; properties: Record<string, never>; geometry: { type: "LineString"; coordinates: number[][] } }[] = [];
  for (let lng = -180; lng < 180; lng += step) {
    const coordinates: number[][] = [];
    for (let lat = -80; lat <= 80; lat += 2) coordinates.push([lng, lat]);
    features.push({ type: "Feature", properties: {}, geometry: { type: "LineString", coordinates } });
  }
  for (let lat = -75; lat <= 75; lat += step) {
    const coordinates: number[][] = [];
    for (let lng = -180; lng <= 180; lng += 2) coordinates.push([lng, lat]);
    features.push({ type: "Feature", properties: {}, geometry: { type: "LineString", coordinates } });
  }
  return { type: "FeatureCollection" as const, features };
}
