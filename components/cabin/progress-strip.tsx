"use client";

import type { Airport, Lang } from "@/lib/flight/types";
import type { FlightStoreState } from "@/lib/stores/flight-store";
import { cityName } from "@/lib/airports/data";
import { t, type MessageKey } from "@/lib/i18n";
import { distance, type UnitSystem } from "@/lib/units";
import { formatClock } from "@/lib/time";
import { FadeText } from "@/components/shared/fade-text";
import { AirlinerIcon } from "@/components/shared/icons";

interface Props {
  state: FlightStoreState;
  lang: Lang;
  units: UnitSystem;
}

function Endpoint({
  airport,
  time,
  label,
  lang,
  align,
}: {
  airport: Airport;
  time: string;
  label: MessageKey;
  lang: Lang;
  align: "left" | "right";
}) {
  return (
    <div className={`w-[clamp(7rem,12vw,11rem)] shrink-0 ${align === "right" ? "text-right" : ""}`}>
      <div className="text-[clamp(1.8rem,2.6vw,2.6rem)] leading-none font-semibold tracking-tight">{airport.iata}</div>
      <div className="mt-1 truncate text-sm text-white/80">
        <FadeText swapKey={`${lang}-${airport.iata}`}>{cityName(airport, lang)}</FadeText>
      </div>
      <div className="mt-0.5 text-xs text-white/50 tabular-nums">
        <FadeText swapKey={`${lang}-${label}`}>{t(lang, label)}</FadeText> {time}
      </div>
    </div>
  );
}

function Distance({
  lang,
  k,
  km,
  units,
  align = "left",
}: {
  lang: Lang;
  k: MessageKey;
  km: number;
  units: UnitSystem;
  align?: "left" | "right";
}) {
  const q = distance(lang, km, units);
  return (
    <div className={align === "right" ? "text-right" : ""}>
      <div className="text-[10px] font-semibold tracking-[0.18em] text-white/50 uppercase">
        <FadeText swapKey={`${lang}-${k}`}>{t(lang, k)}</FadeText>
      </div>
      <div className="mt-0.5 text-base font-semibold">
        {q.value}
        <span className="ml-1 text-xs font-medium text-white/55">{q.unit}</span>
      </div>
    </div>
  );
}

export function ProgressStrip({ state, lang, units }: Props) {
  const { plan } = state;
  if (!plan) return null;
  const pct = Math.min(100, Math.max(0, state.progressPct));
  const tocPct = (plan.profile.topOfClimbKm / plan.distanceKm) * 100;
  const todPct = (plan.profile.topOfDescentKm / plan.distanceKm) * 100;

  return (
    // On a phone the disclaimer below wraps onto two lines: keep the aircraft marker clear of it.
    <div className="pointer-events-none absolute inset-x-[3vw] bottom-[max(5vh,4.5rem)] z-10 sm:bottom-[5vh]">
      <div className="flex items-end gap-[2vw]">
        <Endpoint
          airport={plan.origin}
          time={formatClock(plan.departureUnix, plan.origin.timezone)}
          label="departure"
          lang={lang}
          align="left"
        />
        <div className="min-w-0 flex-1 pb-2">
          <div className="mb-3 flex items-end justify-between gap-4 tabular-nums">
            <Distance lang={lang} k="distanceTravelled" km={state.distanceFlownKm} units={units} />
            <Distance lang={lang} k="distanceToDestination" km={state.distanceRemainingKm} units={units} align="right" />
          </div>
          <div className="relative h-1.5 rounded-full bg-white/15">
            <div
              className="absolute inset-y-0 left-0 rounded-full bg-gradient-to-r from-white/40 via-accent-soft to-accent"
              style={{ width: `${pct}%` }}
            />
            {!plan.profile.compressed &&
              [tocPct, todPct].map((p) => (
                <span key={p} className="absolute top-1/2 h-3 w-px -translate-y-1/2 bg-white/40" style={{ left: `${p}%` }} />
              ))}
            <div className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2" style={{ left: `${pct}%` }}>
              <div className="flex size-9 items-center justify-center rounded-full bg-white shadow-lg ring-4 shadow-black/50 ring-accent/30">
                <AirlinerIcon className="size-5 rotate-90 text-ink" />
              </div>
            </div>
          </div>
        </div>
        <Endpoint
          airport={plan.destination}
          time={formatClock(plan.arrivalUnix, plan.destination.timezone)}
          label="arrival"
          lang={lang}
          align="right"
        />
      </div>
    </div>
  );
}
