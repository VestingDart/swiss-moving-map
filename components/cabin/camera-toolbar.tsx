"use client";

import { Earth, LocateFixed, Map as MapIcon, MapPin, Navigation, Sparkles, Sunrise, type LucideIcon } from "lucide-react";
import type { Lang } from "@/lib/flight/types";
import type { CameraMode, CameraSetting } from "@/lib/map/camera";
import type { CabinSettings } from "@/lib/hooks/use-cabin-settings";
import { LANGS, t, type MessageKey } from "@/lib/i18n";
import { FadeText } from "@/components/shared/fade-text";

const CAMERA_OPTIONS: { value: CameraSetting; Icon: LucideIcon; label: MessageKey }[] = [
  { value: "auto", Icon: Sparkles, label: "cameraAuto" },
  { value: "overview", Icon: MapIcon, label: "cameraOverview" },
  { value: "globe", Icon: Earth, label: "cameraGlobe" },
  { value: "follow", Icon: Navigation, label: "cameraFollow" },
  { value: "horizon", Icon: Sunrise, label: "cameraHorizon" },
  { value: "local", Icon: LocateFixed, label: "cameraLocal" },
  { value: "destination", Icon: MapPin, label: "cameraDestination" },
];

const MODE_LABEL: Record<CameraMode, MessageKey> = {
  overview: "cameraOverview",
  globe: "cameraGlobe",
  follow: "cameraFollow",
  horizon: "cameraHorizon",
  local: "cameraLocal",
  destination: "cameraDestination",
};

const LANG_CYCLE: CabinSettings["lang"][] = ["auto", ...LANGS];

interface Props {
  lang: Lang;
  settings: CabinSettings;
  activeMode: CameraMode | null;
  onChange: (patch: Partial<CabinSettings>) => void;
}

const buttonBase =
  "group relative flex size-11 items-center justify-center rounded-xl transition-colors duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white";

export function CameraToolbar({ lang, settings, activeMode, onChange }: Props) {
  const nextLang = LANG_CYCLE[(LANG_CYCLE.indexOf(settings.lang) + 1) % LANG_CYCLE.length];

  return (
    <nav className="pointer-events-auto absolute top-1/2 left-[3vw] z-20 hidden -translate-y-1/2 flex-col items-start gap-3 md:flex">
      <div className="flex flex-col gap-1 rounded-2xl bg-black/40 p-1.5 shadow-2xl ring-1 shadow-black/40 ring-white/10 backdrop-blur-xl">
        {CAMERA_OPTIONS.map(({ value, Icon, label }) => {
          const active = settings.camera === value;
          return (
            <button
              key={value}
              type="button"
              onClick={() => onChange({ camera: value })}
              aria-pressed={active}
              aria-label={t(lang, label)}
              className={`${buttonBase} ${active ? "bg-white text-ink" : "text-white/75 hover:bg-white/10 hover:text-white"}`}
            >
              <Icon className="size-5" />
              <span className="pointer-events-none absolute left-full ml-3 rounded-lg bg-black/75 px-2.5 py-1 text-xs whitespace-nowrap text-white opacity-0 ring-1 ring-white/10 transition-opacity group-hover:opacity-100">
                {t(lang, label)}
              </span>
            </button>
          );
        })}
        <div className="mx-2 my-1 h-px bg-white/10" />
        <button
          type="button"
          onClick={() => onChange({ lang: nextLang })}
          aria-label={t(lang, "language")}
          className={`${buttonBase} text-[11px] font-bold tracking-wider text-white/85 hover:bg-white/10`}
        >
          {settings.lang === "auto" ? (
            <span className="flex flex-col items-center leading-none">
              <span className="text-[8px] font-semibold text-white/50">AUTO</span>
              <span>{lang.toUpperCase()}</span>
            </span>
          ) : (
            settings.lang.toUpperCase()
          )}
        </button>
        <button
          type="button"
          onClick={() => onChange({ units: settings.units === "metric" ? "imperial" : "metric" })}
          aria-label={t(lang, "units")}
          className={`${buttonBase} text-[11px] font-bold tracking-wider text-white/85 hover:bg-white/10`}
        >
          {settings.units === "metric" ? "km" : "mi"}
        </button>
      </div>
      {settings.camera === "auto" && activeMode && (
        <div className="rounded-full bg-black/40 px-3 py-1 text-[11px] font-medium text-white/70 ring-1 ring-white/10 backdrop-blur">
          <FadeText swapKey={`${lang}-${activeMode}`}>{t(lang, MODE_LABEL[activeMode])}</FadeText>
        </div>
      )}
    </nav>
  );
}
