"use client";

import { useMemo } from "react";
import type { FlightStoreState } from "@/lib/stores/flight-store";
import type { GeoData } from "./use-geo-data";
import { areaNear, type Area } from "@/lib/geo/areas";
import { nearest, peakWeight, placeWeight, type Nearby, type Peak, type Place } from "@/lib/geo/places";
import { nextSunEvent, sunEventsForFlight, type SunEvent } from "@/lib/flight/sun-events";
import { daylightState, solarElevationDeg, subsolarPoint, type DaylightState } from "@/lib/flight/sun";

export interface FlightInsights {
  area: Area | null;
  places: Nearby<Place>[];
  peaks: Nearby<Peak>[];
  sunEvents: SunEvent[];
  nextSun: SunEvent | null;
  daylight: DaylightState | null;
}

const EMPTY: FlightInsights = { area: null, places: [], peaks: [], sunEvents: [], nextSun: null, daylight: null };

/** What is below and around the aircraft, and when the sun rises or sets next. */
export function useFlightInsights(state: FlightStoreState, geo: GeoData | null): FlightInsights {
  const { plan, currentPosition, headingDeg, altitudeFt, elapsedSec, simTimeUnix } = state;

  const sunEvents = useMemo(() => (plan ? sunEventsForFlight(plan) : []), [plan]);

  // Lookups only when the aircraft has moved a few kilometres.
  const lat = currentPosition ? Math.round(currentPosition.lat * 20) / 20 : null;
  const lng = currentPosition ? Math.round(currentPosition.lng * 20) / 20 : null;
  const heading = Math.round(headingDeg / 5) * 5;
  const high = altitudeFt > 15_000;

  const around = useMemo(() => {
    if (!geo || lat === null || lng === null) return null;
    const position = { lat, lng };
    const radius = high ? 260 : 90;
    return {
      area: areaNear(geo.areas, position),
      places: nearest(geo.places, position, heading, { maxKm: radius, limit: 3, weight: placeWeight }),
      peaks: nearest(geo.peaks, position, heading, { maxKm: radius * 1.2, limit: 1, weight: peakWeight }),
    };
  }, [geo, lat, lng, heading, high]);

  if (!plan || !currentPosition) return EMPTY;
  const daylight =
    simTimeUnix === null ? null : daylightState(solarElevationDeg(currentPosition, subsolarPoint(simTimeUnix)));
  return {
    area: around?.area ?? null,
    places: around?.places ?? [],
    peaks: around?.peaks ?? [],
    sunEvents,
    nextSun: nextSunEvent(sunEvents, elapsedSec),
    daylight,
  };
}
