"use client";

import { useCallback, useEffect, useState } from "react";

/** Where a newly started flight begins on its timeline. */
export type StartPoint = "boarding" | "takeoff" | "cruise";

export interface PlannerSettings {
  origin: string;
  destination: string;
  /** "now": off-block a few minutes from now; "custom": local time at the origin. */
  departure: "now" | "custom";
  /** Local date at the origin, "YYYY-MM-DD" (custom departure). */
  date: string;
  /** Local time at the origin, "HH:MM" (custom departure). */
  time: string;
  /** Empty: the generated flight number. */
  flightNumber: string;
  startAt: StartPoint;
  /** Simulation speed for new flights. */
  speed: number;
}

export const PLANNER_DEFAULTS: PlannerSettings = {
  origin: "ZRH",
  destination: "JFK",
  departure: "now",
  date: "",
  time: "13:10",
  flightNumber: "",
  startAt: "boarding",
  speed: 60,
};

const STORAGE_KEY = "swiss-moving-map:planner";

/** The control page's planning form, remembered across reloads. */
export function usePlanner(): [PlannerSettings, (patch: Partial<PlannerSettings>) => void] {
  const [settings, setSettings] = useState<PlannerSettings>(PLANNER_DEFAULTS);

  useEffect(() => {
    try {
      const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "{}") as Partial<PlannerSettings>;
      setSettings({ ...PLANNER_DEFAULTS, ...stored });
    } catch {
      // Corrupt or unavailable storage: keep the defaults.
    }
  }, []);

  const update = useCallback((patch: Partial<PlannerSettings>) => {
    setSettings((current) => {
      const next = { ...current, ...patch };
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Settings just don't persist.
      }
      return next;
    });
  }, []);

  return [settings, update];
}
