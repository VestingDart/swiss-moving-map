"use client";

import { useEffect, useState } from "react";
import { buildAreaIndex, type AreaCollectionJson, type AreaIndex } from "@/lib/geo/areas";
import { parsePeaks, parsePlaces, type LabelsJson, type Peak, type Place, type PlacesJson } from "@/lib/geo/places";

export interface GeoData {
  areas: AreaIndex;
  places: Place[];
  peaks: Peak[];
}

let pending: Promise<GeoData> | null = null;

async function fetchJson<T>(url: string): Promise<T> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
  return (await response.json()) as T;
}

/** Loads the lookup data once per page (the map fetches the same files from the HTTP cache). */
export function loadGeoData(): Promise<GeoData> {
  pending ??= Promise.all([
    fetchJson<AreaCollectionJson>("/geo/areas.json"),
    fetchJson<PlacesJson>("/geo/places.json"),
    fetchJson<LabelsJson>("/geo/labels.json"),
  ]).then(([areas, places, labels]) => ({
    areas: buildAreaIndex(areas),
    places: parsePlaces(places),
    peaks: parsePeaks(labels),
  }));
  pending.catch(() => {
    pending = null;
  });
  return pending;
}

export function useGeoData(): GeoData | null {
  const [data, setData] = useState<GeoData | null>(null);
  useEffect(() => {
    let alive = true;
    loadGeoData()
      .then((d) => alive && setData(d))
      .catch((error: unknown) => console.warn("Geo data unavailable", error));
    return () => {
      alive = false;
    };
  }, []);
  return data;
}
