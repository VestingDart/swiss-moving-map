"use client";

import { useEffect, useState } from "react";
import { useFlightStore, type FlightStoreState } from "@/lib/stores/flight-store";

/**
 * The flight state, re-rendered at most every `intervalMs`.
 *
 * The engine updates the store on every animation frame; text read-outs
 * don't need 60 updates per second, so views subscribe through this hook
 * instead of re-rendering on every frame.
 */
export function useFlightSnapshot(intervalMs = 250): FlightStoreState {
  const [snapshot, setSnapshot] = useState<FlightStoreState>(() => useFlightStore.getState());

  useEffect(() => {
    let last = 0;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const flush = () => {
      timer = null;
      last = performance.now();
      setSnapshot(useFlightStore.getState());
    };
    flush();
    const unsubscribe = useFlightStore.subscribe(() => {
      const elapsed = performance.now() - last;
      if (elapsed >= intervalMs) flush();
      else timer ??= setTimeout(flush, intervalMs - elapsed);
    });
    return () => {
      unsubscribe();
      if (timer) clearTimeout(timer);
    };
  }, [intervalMs]);

  return snapshot;
}
