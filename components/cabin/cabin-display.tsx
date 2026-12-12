"use client";

import { useMemo, useState } from "react";
import { AnimatePresence } from "framer-motion";
import { FlightGlobe } from "@/components/map/flight-globe";
import { Disclaimer, MAP_CREDITS } from "@/components/shared/disclaimer";
import { useFlightSnapshot } from "@/lib/hooks/use-flight-snapshot";
import { useGeoData } from "@/lib/hooks/use-geo-data";
import { useFlightInsights } from "@/lib/hooks/use-flight-insights";
import { useCabinSettings } from "@/lib/hooks/use-cabin-settings";
import { useRotation } from "@/lib/hooks/use-rotation";
import { BREAKPOINTS, useMediaQuery } from "@/lib/hooks/use-media-query";
import { LANGS } from "@/lib/i18n";
import type { CameraMode } from "@/lib/map/camera";
import { CabinHeader } from "./cabin-header";
import { InfoPanel } from "./info-panel";
import { ProgressStrip } from "./progress-strip";
import { CameraToolbar } from "./camera-toolbar";
import { ArrivalOverlay, IdleOverlay, WelcomeOverlay } from "./overlays";

/** Seconds each language stays on screen in automatic mode. */
const LANGUAGE_INTERVAL_MS = 9000;

/**
 * The passenger moving map: a full-screen 3D globe with the flight's key
 * facts around it, rotating through German, French, Italian and English.
 * Read-only: it only displays the shared flight state.
 */
export function CabinDisplay() {
  const state = useFlightSnapshot(250);
  const geo = useGeoData();
  const insights = useFlightInsights(state, geo);
  const [settings, updateSettings] = useCabinSettings();
  const rotatingLang = useRotation(LANGS, LANGUAGE_INTERVAL_MS, settings.lang === "auto");
  const lang = settings.lang === "auto" ? rotatingLang : settings.lang;
  const [activeMode, setActiveMode] = useState<CameraMode | null>(null);
  const wide = useMediaQuery(BREAKPOINTS.lg);
  const medium = useMediaQuery(BREAKPOINTS.md);

  const hasFlight = state.plan !== null;
  const boarding = hasFlight && state.phase === "AT_GATE" && state.status !== "arrived";
  const arrived = hasFlight && (state.status === "arrived" || state.phase === "TAXI_IN");

  // Screen areas taken by the header, the info column, the toolbar and the
  // progress strip: the camera frames the flight in what is left.
  const insets = useMemo(
    () =>
      hasFlight
        ? { top: 0.18, right: wide ? 0.27 : 0, bottom: 0.17, left: medium ? 0.07 : 0 }
        : { top: 0, right: 0, bottom: 0, left: medium ? 0.3 : 0 },
    [hasFlight, wide, medium],
  );

  return (
    <main className="space-backdrop fixed inset-0 overflow-hidden text-white select-none">
      <FlightGlobe
        lang={lang}
        camera={settings.camera}
        insets={insets}
        onActiveModeChange={setActiveMode}
        className="absolute inset-0"
      />

      {/* Scrims keep the text legible over bright daylight imagery. */}
      <div className="pointer-events-none absolute inset-x-0 top-0 h-[34vh] bg-gradient-to-b from-black/95 via-black/75 via-40% to-transparent" />
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-[32vh] bg-gradient-to-t from-black/95 via-black/80 via-40% to-transparent" />
      {hasFlight && (
        <div className="pointer-events-none absolute inset-y-0 right-0 hidden w-[40vw] bg-gradient-to-l from-black/60 via-black/25 to-transparent lg:block" />
      )}
      {!hasFlight && (
        <div className="pointer-events-none absolute inset-y-0 left-0 w-[45vw] bg-gradient-to-r from-black/60 via-black/20 to-transparent" />
      )}

      {hasFlight && (
        <>
          <CabinHeader state={state} lang={lang} />
          {!boarding && !arrived && <InfoPanel state={state} insights={insights} lang={lang} units={settings.units} />}
          <ProgressStrip state={state} lang={lang} units={settings.units} />
          <CameraToolbar lang={lang} settings={settings} activeMode={activeMode} onChange={updateSettings} />
        </>
      )}

      <AnimatePresence>
        {!hasFlight && <IdleOverlay key="idle" lang={lang} />}
        {boarding && <WelcomeOverlay key="welcome" state={state} lang={lang} units={settings.units} />}
        {arrived && <ArrivalOverlay key="arrival" state={state} lang={lang} />}
      </AnimatePresence>

      <footer className="pointer-events-none absolute inset-x-0 bottom-0 z-10 flex items-end justify-between gap-6 px-[3vw] pb-[1.3vh] text-[10px] text-white/35">
        <Disclaimer />
        <span className="hidden text-right sm:block">{MAP_CREDITS}</span>
      </footer>
    </main>
  );
}
