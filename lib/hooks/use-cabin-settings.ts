"use client";

import { useCallback, useEffect, useState } from "react";
import type { Lang } from "@/lib/flight/types";
import type { UnitSystem } from "@/lib/units";
import { CAMERA_MODES, type CameraSetting } from "@/lib/map/camera";
import { LANGS } from "@/lib/i18n";

export interface CabinSettings {
  /** "auto" rotates DE → FR → IT → EN. */
  lang: Lang | "auto";
  units: UnitSystem;
  camera: CameraSetting;
}

const DEFAULTS: CabinSettings = { lang: "auto", units: "metric", camera: "auto" };
const STORAGE_KEY = "swiss-moving-map:cabin-settings";

function parse(raw: Record<string, unknown>): Partial<CabinSettings> {
  const out: Partial<CabinSettings> = {};
  if (raw.lang === "auto" || LANGS.includes(raw.lang as Lang)) out.lang = raw.lang as CabinSettings["lang"];
  if (raw.units === "metric" || raw.units === "imperial") out.units = raw.units;
  if (raw.camera === "auto" || CAMERA_MODES.includes(raw.camera as never)) out.camera = raw.camera as CameraSetting;
  return out;
}

/**
 * Passenger display settings: remembered per screen in localStorage, and
 * overridable by URL (`/?lang=fr&units=imperial&camera=follow`) for kiosk
 * set-ups and screenshots.
 */
export function useCabinSettings(): [CabinSettings, (patch: Partial<CabinSettings>) => void] {
  const [settings, setSettings] = useState<CabinSettings>(DEFAULTS);

  useEffect(() => {
    let stored: Partial<CabinSettings> = {};
    try {
      stored = parse(JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "{}") as Record<string, unknown>);
    } catch {
      stored = {};
    }
    const fromUrl = parse(Object.fromEntries(new URLSearchParams(window.location.search)));
    setSettings({ ...DEFAULTS, ...stored, ...fromUrl });
  }, []);

  const update = useCallback((patch: Partial<CabinSettings>) => {
    setSettings((current) => {
      const next = { ...current, ...patch };
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Private mode or full storage: settings just don't persist.
      }
      return next;
    });
  }, []);

  return [settings, update];
}
