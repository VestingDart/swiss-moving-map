// Cities and peaks near the aircraft, with distance and side ("Bern, 42 km
// to the left"). Works on public/geo/places.json and labels.json.

import type { Lang, LatLng } from "@/lib/flight/types";
import { haversineKm, initialBearing } from "@/lib/flight/route";

export interface PlaceNames {
  n: string;
  de?: string;
  fr?: string;
  it?: string;
}

export interface Place {
  names: PlaceNames;
  position: LatLng;
  population: number;
  /** Natural Earth scale rank, 0 (most important) … 10. */
  rank: number;
  capital: boolean;
  iso: string;
}

export interface Peak {
  names: PlaceNames;
  position: LatLng;
  elevationM: number;
  rank: number;
}

interface PointFeature<P> {
  type: "Feature";
  properties: P;
  geometry: { type: "Point"; coordinates: number[] };
}

export interface PlacesJson {
  type: "FeatureCollection";
  features: PointFeature<PlaceNames & { pop: number; r: number; cap: number; iso: string; z: number }>[];
}

export interface LabelsJson {
  type: "FeatureCollection";
  features: PointFeature<PlaceNames & { k: string; r: number; z: number; ele?: number }>[];
}

const namesOf = ({ n, de, fr, it }: PlaceNames): PlaceNames => ({ n, de, fr, it });

export function parsePlaces(json: PlacesJson): Place[] {
  return json.features.map((f) => ({
    names: namesOf(f.properties),
    position: { lng: f.geometry.coordinates[0], lat: f.geometry.coordinates[1] },
    population: f.properties.pop,
    rank: f.properties.r,
    capital: f.properties.cap === 1,
    iso: f.properties.iso,
  }));
}

export function parsePeaks(json: LabelsJson): Peak[] {
  return json.features
    .filter((f) => f.properties.k === "peak" && f.properties.ele)
    .map((f) => ({
      names: namesOf(f.properties),
      position: { lng: f.geometry.coordinates[0], lat: f.geometry.coordinates[1] },
      elevationM: f.properties.ele ?? 0,
      rank: f.properties.r,
    }));
}

export function placeName(names: PlaceNames, lang: Lang): string {
  return (lang === "en" ? undefined : names[lang]) ?? names.n;
}

export type Side = "ahead" | "right" | "behind" | "left";

/** Where a bearing lies relative to the aircraft's track. */
export function relativeSide(trackDeg: number, bearingDeg: number): Side {
  const rel = (((bearingDeg - trackDeg) % 360) + 540) % 360 - 180; // −180…180
  if (Math.abs(rel) <= 30) return "ahead";
  if (Math.abs(rel) >= 150) return "behind";
  return rel > 0 ? "right" : "left";
}

export interface Nearby<T> {
  item: T;
  distanceKm: number;
  bearingDeg: number;
  side: Side;
}

/**
 * The most notable items within `maxKm`: each candidate is scored by
 * importance divided by distance, so a big city a little further away beats
 * a village right below.
 */
export function nearest<T extends { position: LatLng }>(
  items: readonly T[],
  position: LatLng,
  trackDeg: number,
  options: { maxKm: number; limit: number; weight: (item: T) => number },
): Nearby<T>[] {
  const { maxKm, limit, weight } = options;
  // Cheap pre-filter on latitude before the haversine.
  const maxLatDelta = maxKm / 111;
  const candidates: (Nearby<T> & { score: number })[] = [];
  for (const item of items) {
    if (Math.abs(item.position.lat - position.lat) > maxLatDelta) continue;
    const d = haversineKm(position, item.position);
    if (d > maxKm) continue;
    const bearing = initialBearing(position, item.position);
    candidates.push({
      item,
      distanceKm: d,
      bearingDeg: bearing,
      side: relativeSide(trackDeg, bearing),
      score: weight(item) / (d + 25),
    });
  }
  return candidates
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map(({ score: _score, ...rest }) => rest);
}

/** Importance weight for a city: logarithmic in population, capitals boosted. */
export const placeWeight = (p: Place): number => Math.log10(Math.max(p.population, 1000)) * (p.capital ? 1.6 : 1);

/** Importance weight for a peak: higher is better, Natural Earth rank boosts famous ones. */
export const peakWeight = (p: Peak): number => (p.elevationM / 1000) * (1 + (7 - Math.min(p.rank, 7)) * 0.15);
