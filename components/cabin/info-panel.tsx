"use client";

import type { ReactNode } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowDown, ArrowUp, Gauge, Moon, Mountain, MountainSnow, Sun, Sunrise, Sunset, Thermometer, Wind } from "lucide-react";
import type { Lang } from "@/lib/flight/types";
import type { FlightStoreState } from "@/lib/stores/flight-store";
import type { FlightInsights } from "@/lib/hooks/use-flight-insights";
import { cityName } from "@/lib/airports/data";
import { areaName } from "@/lib/geo/areas";
import { placeName } from "@/lib/geo/places";
import { formatNumber, t, type MessageKey } from "@/lib/i18n";
import { altitude, distance, speed, temperature, type Quantity, type UnitSystem } from "@/lib/units";
import { formatClock, formatDuration } from "@/lib/time";
import { FadeText } from "@/components/shared/fade-text";
import { useRotation } from "@/lib/hooks/use-rotation";
import { useMediaQuery } from "@/lib/hooks/use-media-query";

interface Props {
  state: FlightStoreState;
  insights: FlightInsights;
  lang: Lang;
  units: UnitSystem;
}

export function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <section
      className={`rounded-2xl bg-black/45 p-[clamp(0.9rem,2.1vh,1.25rem)] shadow-2xl shadow-black/40 ring-1 ring-white/10 backdrop-blur-xl ${className}`}
    >
      {children}
    </section>
  );
}

export function Label({
  lang,
  k,
  vars,
  tight = false,
}: {
  lang: Lang;
  k: MessageKey;
  vars?: Record<string, string | number>;
  /** Narrow columns: less letter spacing. */
  tight?: boolean;
}) {
  const text = t(lang, k, vars);
  return (
    <div className={`text-[11px] font-semibold text-white/55 uppercase ${tight ? "tracking-[0.08em]" : "tracking-[0.16em]"}`}>
      <FadeText swapKey={`${lang}-${text}`}>{text}</FadeText>
    </div>
  );
}

function Metric({
  icon,
  label,
  value,
  lang,
  trend,
}: {
  icon: ReactNode;
  label: MessageKey;
  value: Quantity | null;
  lang: Lang;
  /** Climbing or descending: a small arrow after the value. */
  trend?: "up" | "down" | null;
}) {
  return (
    <div className="min-w-0">
      <div className="flex min-w-0 items-center gap-1.5 text-white/55">
        <span className="shrink-0">{icon}</span>
        <div className="min-w-0 truncate">
          <Label lang={lang} k={label} tight />
        </div>
      </div>
      <div className="mt-1.5 flex items-center truncate text-[clamp(1.3rem,2.7vh,1.5rem)] font-semibold tabular-nums">
        {value ? (
          <>
            {value.value}
            <span className="ml-1 text-sm font-medium text-white/55">{value.unit}</span>
            {trend === "up" && <ArrowUp className="ml-1.5 size-4 text-emerald-300" aria-hidden="true" />}
            {trend === "down" && <ArrowDown className="ml-1.5 size-4 text-sky-300" aria-hidden="true" />}
          </>
        ) : (
          <span className="text-white/40">—</span>
        )}
      </div>
    </div>
  );
}

const SIDE_KEY = { left: "left", right: "right", ahead: "ahead", behind: "behind" } as const;

export function InfoPanel({ state, insights, lang, units }: Props) {
  const { plan } = state;
  if (!plan) return null;
  const airborne = !["AT_GATE", "TAXI_OUT", "TAXI_IN"].includes(state.phase) && state.status !== "arrived";
  const beforeTakeoff = state.elapsedSec < plan.profile.takeoffSec;
  const windKts = Math.abs(state.windComponentKts);
  const headwind = state.windComponentKts < 0;

  const trend = !airborne || Math.abs(state.verticalSpeedFpm) < 300 ? null : state.verticalSpeedFpm > 0 ? "up" : "down";

  return (
    <aside className="pointer-events-none absolute top-[21vh] right-[3vw] z-10 hidden w-[min(390px,27vw)] flex-col gap-[clamp(0.5rem,1.3vh,0.75rem)] lg:flex">
      <Card>
        <Label lang={lang} k={beforeTakeoff ? "flightTime" : "timeToDestination"} />
        <div className="mt-2 text-[clamp(2rem,4.8vh,2.6rem)] leading-none font-light tracking-tight tabular-nums">
          {formatDuration(beforeTakeoff ? plan.profile.landingSec - plan.profile.takeoffSec : state.timeToLandingSec)}
        </div>
        <div className="mt-3 flex items-baseline justify-between gap-3 text-sm text-white/65">
          <FadeText swapKey={`${lang}-eta`}>{t(lang, "estimatedArrival")}</FadeText>
          <span className="font-semibold text-white tabular-nums">
            {formatClock(plan.arrivalUnix, plan.destination.timezone)}
            <span className="ml-1.5 font-normal text-white/50">{cityName(plan.destination, lang)}</span>
          </span>
        </div>
        <div className="mt-4 h-1 overflow-hidden rounded-full bg-white/10">
          <div
            className="h-full rounded-full bg-gradient-to-r from-accent-soft to-accent"
            style={{ width: `${Math.min(100, Math.max(0, state.progressPct)).toFixed(2)}%` }}
          />
        </div>
      </Card>

      <Card className="grid grid-cols-2 gap-x-5 gap-y-4">
        <Metric
          lang={lang}
          icon={<Mountain className="size-3.5" />}
          label="altitude"
          value={altitude(lang, state.altitudeFt, units)}
          trend={trend}
        />
        <Metric lang={lang} icon={<Gauge className="size-3.5" />} label="groundSpeed" value={speed(lang, state.groundSpeedKts, units)} />
        <Metric
          lang={lang}
          icon={<Thermometer className="size-3.5" />}
          label="outsideTemp"
          value={temperature(lang, state.outsideAirTempC, units)}
        />
        <Metric
          lang={lang}
          icon={<Wind className="size-3.5" />}
          label={headwind ? "headwind" : "tailwind"}
          value={airborne && windKts >= 2 ? speed(lang, windKts, units) : null}
        />
      </Card>

      <InsightSlot state={state} insights={insights} lang={lang} units={units} />
    </aside>
  );
}

/** Seconds each insight card stays up when only one fits. */
const INSIGHT_INTERVAL_MS = 11_000;
const INSIGHTS = ["area", "sun"] as const;

/**
 * Where we are and what the sun does next. Tall screens show both cards;
 * shorter ones alternate between them, like the info pages of a real
 * moving map.
 */
function InsightSlot({ state, insights, lang, units }: Props) {
  const tall = useMediaQuery("(min-height: 1000px)");
  const current = useRotation(INSIGHTS, INSIGHT_INTERVAL_MS, !tall);
  if (tall) {
    return (
      <>
        <AreaCard insights={insights} lang={lang} units={units} />
        <SunCard state={state} insights={insights} lang={lang} />
      </>
    );
  }
  return (
    <AnimatePresence mode="wait" initial={false}>
      <motion.div
        key={current}
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: -8 }}
        transition={{ duration: 0.45, ease: "easeOut" }}
      >
        {current === "area" ? (
          <AreaCard insights={insights} lang={lang} units={units} />
        ) : (
          <SunCard state={state} insights={insights} lang={lang} />
        )}
      </motion.div>
    </AnimatePresence>
  );
}

function AreaCard({ insights, lang, units }: { insights: FlightInsights; lang: Lang; units: UnitSystem }) {
  const area = insights.area;
  const areaText = area ? areaName(area, lang) : t(lang, "unknownArea");
  const peak = insights.peaks[0];
  return (
    <Card>
      <Label lang={lang} k="flyingOver" />
      <div className="mt-2 text-[clamp(1.4rem,3.1vh,1.7rem)] leading-tight font-light">
        <FadeText swapKey={`${lang}-${areaText}`}>{areaText}</FadeText>
      </div>
      {(insights.places.length > 0 || peak) && (
        <ul className="mt-3 space-y-1.5 text-sm">
          {insights.places.slice(0, 2).map((p) => (
            <li key={p.item.names.n} className="flex items-baseline justify-between gap-3">
              <span className="truncate text-white/90">{placeName(p.item.names, lang)}</span>
              <span className="shrink-0 text-white/55 tabular-nums">
                {formatQuantityShort(distance(lang, p.distanceKm, units))} · {t(lang, SIDE_KEY[p.side])}
              </span>
            </li>
          ))}
          {peak && (
            <li className="flex items-baseline justify-between gap-3">
              <span className="flex min-w-0 items-center gap-1.5 truncate text-amber-100/90">
                <MountainSnow className="size-3.5 shrink-0" />
                {placeName(peak.item.names, lang)}
                <span className="text-white/45">{formatNumber(lang, peak.item.elevationM)} m</span>
              </span>
              <span className="shrink-0 text-white/55 tabular-nums">
                {formatQuantityShort(distance(lang, peak.distanceKm, units))} · {t(lang, SIDE_KEY[peak.side])}
              </span>
            </li>
          )}
        </ul>
      )}
    </Card>
  );
}

function formatQuantityShort(q: Quantity): string {
  return `${q.value} ${q.unit}`;
}

function SunCard({ state, insights, lang }: { state: FlightStoreState; insights: FlightInsights; lang: Lang }) {
  const next = insights.nextSun;
  const isDay = insights.daylight === "day" || insights.daylight === "golden";
  if (next && state.plan) {
    const inSec = next.elapsedSec - state.elapsedSec;
    const Icon = next.type === "sunrise" ? Sunrise : Sunset;
    return (
      <Card className="flex items-center gap-4">
        <span
          className={`flex size-11 shrink-0 items-center justify-center rounded-full ${
            next.type === "sunrise" ? "bg-amber-400/15 text-amber-300" : "bg-orange-500/15 text-orange-300"
          }`}
        >
          <Icon className="size-5" />
        </span>
        <div className="min-w-0">
          <Label lang={lang} k={next.type} />
          <div className="mt-1 text-lg font-medium tabular-nums">
            <FadeText swapKey={`${lang}-${next.type}`}>{t(lang, "inDuration", { duration: formatDuration(inSec) })}</FadeText>
          </div>
        </div>
      </Card>
    );
  }
  return (
    <Card className="flex items-center gap-4">
      <span
        className={`flex size-11 shrink-0 items-center justify-center rounded-full ${
          isDay ? "bg-sky-400/15 text-sky-200" : "bg-indigo-400/15 text-indigo-200"
        }`}
      >
        {isDay ? <Sun className="size-5" /> : <Moon className="size-5" />}
      </span>
      <div className="min-w-0">
        <Label lang={lang} k={isDay ? "daylight" : "night"} />
        <div className="mt-1 text-sm leading-snug text-white/70">
          <FadeText swapKey={`${lang}-none`}>{t(lang, "sunEventNone")}</FadeText>
        </div>
      </div>
    </Card>
  );
}
