"use client";

import { useEffect } from "react";
import { getFlightEngine, type FlightEngine } from "@/lib/flight/engine";
import { getAirport } from "@/lib/airports/data";
import { useFlightStore, type FlightStoreState } from "@/lib/stores/flight-store";

declare global {
  interface Window {
    /** Automation hook for kiosk scripts and screenshots (see README). */
    swissMovingMap?: {
      engine: FlightEngine;
      getAirport: typeof getAirport;
      /** Read-only snapshot of the shared flight state. */
      getState: () => FlightStoreState;
      /** Live MapLibre instances on the page, for screenshot scripts. */
      maps?: unknown[];
    };
  }
}

/**
 * Starts this tab's simulation engine (tick loop + cross-tab sync). Every
 * page that shows flight data renders this once; the engine is a singleton,
 * so several instances are harmless.
 */
export function SimulationRuntime() {
  useEffect(() => {
    const engine = getFlightEngine();
    window.swissMovingMap = { ...window.swissMovingMap, engine, getAirport, getState: useFlightStore.getState };
    return engine.mount();
  }, []);
  return null;
}
