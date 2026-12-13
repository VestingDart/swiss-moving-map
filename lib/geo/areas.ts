// "You are flying over …": which country, sea or ocean lies below a point.
//
// Works on public/geo/areas.json (simplified Natural Earth country and sea
// polygons, see scripts/build-geodata.mjs). Pure functions; the client loads
// the JSON once and builds an index.

import type { Lang, LatLng } from "@/lib/flight/types";
import { destinationPoint, haversineKm, interpolateGreatCircle } from "@/lib/flight/route";

export type AreaKind = "country" | "sea" | "ocean";

type Ring = number[][];
type PolygonCoords = Ring[];

export interface AreaFeatureJson {
  type: "Feature";
  properties: { k: AreaKind; n: string; de?: string; fr?: string; it?: string; iso?: string; r?: number };
  geometry: { type: "Polygon"; coordinates: PolygonCoords } | { type: "MultiPolygon"; coordinates: PolygonCoords[] };
}

export interface AreaCollectionJson {
  type: "FeatureCollection";
  features: AreaFeatureJson[];
}

export interface Area {
  kind: AreaKind;
  /** ISO 3166-1 alpha-2 for countries. */
  iso?: string;
  names: { n: string; de?: string; fr?: string; it?: string };
  polygons: PolygonCoords[];
  bbox: [minLng: number, minLat: number, maxLng: number, maxLat: number];
}

export interface AreaIndex {
  countries: Area[];
  /** Seas, bays and straits — checked before the oceans they lie in. */
  seas: Area[];
  oceans: Area[];
}

function bboxOf(polygons: PolygonCoords[]): Area["bbox"] {
  let minLng = Infinity;
  let minLat = Infinity;
  let maxLng = -Infinity;
  let maxLat = -Infinity;
  for (const polygon of polygons) {
    for (const [lng, lat] of polygon[0]) {
      if (lng < minLng) minLng = lng;
      if (lng > maxLng) maxLng = lng;
      if (lat < minLat) minLat = lat;
      if (lat > maxLat) maxLat = lat;
    }
  }
  return [minLng, minLat, maxLng, maxLat];
}

export function buildAreaIndex(collection: AreaCollectionJson): AreaIndex {
  const index: AreaIndex = { countries: [], seas: [], oceans: [] };
  for (const f of collection.features) {
    const polygons = f.geometry.type === "Polygon" ? [f.geometry.coordinates] : f.geometry.coordinates;
    const { k, n, de, fr, it, iso } = f.properties;
    const area: Area = { kind: k, iso, names: { n, de, fr, it }, polygons, bbox: bboxOf(polygons) };
    if (k === "country") index.countries.push(area);
    else if (k === "ocean") index.oceans.push(area);
    else index.seas.push(area);
  }
  return index;
}

/** Even–odd ray casting against one ring. */
function inRing(lng: number, lat: number, ring: Ring): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > lat !== yj > lat && lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

export function areaContains(area: Area, point: LatLng): boolean {
  const { lng, lat } = point;
  const [minLng, minLat, maxLng, maxLat] = area.bbox;
  if (lng < minLng || lng > maxLng || lat < minLat || lat > maxLat) return false;
  for (const polygon of area.polygons) {
    if (!inRing(lng, lat, polygon[0])) continue;
    let inHole = false;
    for (let h = 1; h < polygon.length; h++) {
      if (inRing(lng, lat, polygon[h])) {
        inHole = true;
        break;
      }
    }
    if (!inHole) return true;
  }
  return false;
}

/** The country below the point, else the sea, else the ocean; null if none matches. */
export function areaAt(index: AreaIndex, point: LatLng): Area | null {
  for (const group of [index.countries, index.seas, index.oceans]) {
    for (const area of group) if (areaContains(area, point)) return area;
  }
  return null;
}

/**
 * Like `areaAt`, but for points that fall between the simplified polygons —
 * coastal waters, narrow sounds, small islands — it looks around the point
 * (rings of `radiiKm` in eight directions) and returns the nearest country,
 * else the nearest sea or ocean.
 */
export function areaNear(index: AreaIndex, point: LatLng, radiiKm: readonly number[] = [12, 30, 60]): Area | null {
  const exact = areaAt(index, point);
  if (exact) return exact;
  for (const group of [index.countries, index.seas, index.oceans]) {
    for (const radius of radiiKm) {
      for (let bearing = 0; bearing < 360; bearing += 45) {
        const probe = destinationPoint(point, bearing, radius);
        for (const area of group) if (areaContains(area, probe)) return area;
      }
    }
  }
  return null;
}

export function areaName(area: Area, lang: Lang): string {
  return (lang === "en" ? undefined : area.names[lang]) ?? area.names.n;
}

export interface OverflownArea {
  area: Area;
  startKm: number;
  endKm: number;
}

/**
 * The sequence of countries and seas along the great circle from `from` to
 * `to`, sampled every `stepKm`. Stretches shorter than `minKm` are dropped
 * (a coastline wiggle is not "flying over a country").
 */
export function overflownAreas(
  index: AreaIndex,
  from: LatLng,
  to: LatLng,
  stepKm = 20,
  minKm = 40,
): OverflownArea[] {
  const total = haversineKm(from, to);
  const steps = Math.max(1, Math.ceil(total / stepKm));
  const raw: OverflownArea[] = [];
  for (let i = 0; i <= steps; i++) {
    const km = (total * i) / steps;
    const area = areaAt(index, interpolateGreatCircle(from, to, i / steps));
    if (!area) continue;
    const last = raw[raw.length - 1];
    if (last && last.area === area) last.endKm = km;
    else raw.push({ area, startKm: km, endKm: km });
  }
  const kept = raw.filter((s, i) => s.endKm - s.startKm >= minKm || i === 0 || i === raw.length - 1);
  // Merge neighbours that became adjacent after dropping short stretches.
  const merged: OverflownArea[] = [];
  for (const s of kept) {
    const last = merged[merged.length - 1];
    if (last && last.area === s.area) last.endKm = s.endKm;
    else merged.push({ ...s });
  }
  return merged;
}
