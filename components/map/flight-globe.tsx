"use client";

import { useEffect, useRef } from "react";
import type { Lang } from "@/lib/flight/types";
import type { CameraMode, CameraSetting } from "@/lib/map/camera";
import {
  NO_INSETS,
  type GlobeController,
  type GlobeVariant,
  type MapLibreModule,
  type RoutePreview,
  type ViewInsets,
} from "./globe-controller";
import "maplibre-gl/dist/maplibre-gl.css";

export interface FlightGlobeProps {
  lang: Lang;
  camera: CameraSetting;
  variant?: GlobeVariant;
  interactive?: boolean;
  /** Screen fractions covered by the interface; the camera frames the flight in the rest. */
  insets?: ViewInsets;
  /** Route to show while no flight is running (e.g. while planning one). */
  preview?: RoutePreview | null;
  /** Reports which view the automatic tour is showing. */
  onActiveModeChange?: (mode: CameraMode) => void;
  className?: string;
}

const MAP_FONT_FAMILIES = ["Map Sans Regular", "Map Sans Medium", "Map Sans Bold", "Map Sans Italic"];
/** Characters from both font subsets, so both files are loaded before the first label. */
const FONT_SAMPLE = "AaÄäÉéŁłŽžĞğ0123";

/**
 * MapLibre rasterises label glyphs once and caches them, so the fonts must
 * be loaded before the map draws its first label.
 */
async function loadMapFonts(timeoutMs = 4000): Promise<void> {
  if (typeof document === "undefined" || !document.fonts) return;
  const loads = MAP_FONT_FAMILIES.map((family) => document.fonts.load(`16px "${family}"`, FONT_SAMPLE));
  await Promise.race([Promise.allSettled(loads), new Promise((resolve) => setTimeout(resolve, timeoutMs))]);
}

/**
 * The 3D moving-map globe. Client-only: MapLibre is imported lazily inside an
 * effect, so it never runs on the server.
 */
export function FlightGlobe({
  lang,
  camera,
  variant = "cabin",
  interactive = true,
  insets = NO_INSETS,
  preview = null,
  onActiveModeChange,
  className,
}: FlightGlobeProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const controllerRef = useRef<GlobeController | null>(null);
  const latest = useRef({ lang, camera, insets, preview, onActiveModeChange });
  const { top, right, bottom, left } = insets;

  useEffect(() => {
    latest.current.preview = preview;
    controllerRef.current?.setPreview(preview);
  }, [preview]);

  useEffect(() => {
    latest.current = { ...latest.current, lang, camera, insets: { top, right, bottom, left }, onActiveModeChange };
    controllerRef.current?.setLang(lang);
    controllerRef.current?.setCamera(camera);
    controllerRef.current?.setInsets({ top, right, bottom, left });
  }, [lang, camera, top, right, bottom, left, onActiveModeChange]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    let cancelled = false;
    void (async () => {
      const [mod, { GlobeController }] = await Promise.all([import("maplibre-gl"), import("./globe-controller")]);
      await loadMapFonts();
      if (cancelled) return;
      const lib = ((mod as unknown as { default?: MapLibreModule }).default ?? mod) as MapLibreModule;
      controllerRef.current = new GlobeController(lib, container, {
        lang: latest.current.lang,
        camera: latest.current.camera,
        variant,
        interactive,
        insets: latest.current.insets,
        preview: latest.current.preview,
        onActiveModeChange: (mode) => latest.current.onActiveModeChange?.(mode),
      });
    })();
    return () => {
      cancelled = true;
      controllerRef.current?.destroy();
      controllerRef.current = null;
    };
  }, [variant, interactive]);

  // MapLibre's stylesheet forces `position: relative` on the map container,
  // so positioning classes go on a wrapper.
  return (
    <div className={className}>
      <div ref={containerRef} className="h-full w-full" data-testid="flight-globe" />
    </div>
  );
}
