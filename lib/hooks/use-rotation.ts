"use client";

import { useEffect, useState } from "react";

/** Cycles through `items`, one step every `intervalMs`, while `enabled`. */
export function useRotation<T>(items: readonly T[], intervalMs: number, enabled = true): T {
  const [index, setIndex] = useState(0);
  useEffect(() => {
    if (!enabled || items.length < 2) return;
    const id = setInterval(() => setIndex((i) => (i + 1) % items.length), intervalMs);
    return () => clearInterval(id);
  }, [items.length, intervalMs, enabled]);
  return items[index % items.length];
}

/** Wall-clock UNIX seconds, refreshed every `intervalMs` (for screens without a flight). */
export function useWallClock(intervalMs = 1000): number | null {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setNow(Date.now() / 1000);
    tick();
    const id = setInterval(tick, intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);
  return now;
}
