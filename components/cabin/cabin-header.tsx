"use client";

import type { Lang } from "@/lib/flight/types";
import type { FlightStoreState } from "@/lib/stores/flight-store";
import { cityName } from "@/lib/airports/data";
import { phaseLabel, t } from "@/lib/i18n";
import { calendarDayOffset, formatClock, formatUtcOffset, timeZoneOffsetMinutes } from "@/lib/time";
import { seatbeltSignOn } from "@/lib/flight/phases";
import { FadeText } from "@/components/shared/fade-text";
import { AirlinerIcon, SeatbeltIcon } from "@/components/shared/icons";

interface Props {
  state: FlightStoreState;
  lang: Lang;
}

function ClockBlock({ city, time, label, lang }: { city: string; time: string; label: string; lang: Lang }) {
  return (
    <div className="text-right">
      <div className="text-[11px] font-semibold tracking-[0.16em] text-white/55 uppercase">
        <FadeText swapKey={`${lang}-${city}`}>{city}</FadeText>
      </div>
      <div className="mt-1 text-[clamp(1.6rem,2.4vw,2.5rem)] leading-none font-light tabular-nums">{time}</div>
      <div className="mt-1 text-[11px] text-white/45">
        <FadeText swapKey={`${lang}-${label}`}>{label}</FadeText>
      </div>
    </div>
  );
}

export function CabinHeader({ state, lang }: Props) {
  const { plan } = state;
  if (!plan) return null;
  const { origin, destination } = plan;
  const now = state.simTimeUnix ?? plan.timelineStartUnix;
  const arrivalDayOffset = calendarDayOffset(plan.departureUnix, origin.timezone, plan.arrivalUnix, destination.timezone);
  const belt = seatbeltSignOn(state.phase, state.altitudeFt, Math.max(origin.elevationFt, destination.elevationFt));
  const onGround = state.phase === "AT_GATE" || state.status === "arrived";

  return (
    <header className="pointer-events-none absolute inset-x-0 top-0 z-10 flex items-start justify-between gap-8 px-[3vw] pt-[3.2vh]">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <span className="rounded-md bg-accent px-2.5 py-1 font-bold tracking-wider text-white shadow-lg shadow-accent/30">
            {plan.flightNumber}
          </span>
          <span className="text-white/75">{plan.aircraft.type}</span>
          <span className="flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-white/85 ring-1 ring-white/10 backdrop-blur">
            <span className="relative flex size-2">
              {!onGround && <span className="absolute inline-flex size-full animate-ping rounded-full bg-emerald-400/70" />}
              <span className="relative inline-flex size-2 rounded-full bg-emerald-400" />
            </span>
            <FadeText swapKey={`${lang}-${state.phase}`}>{phaseLabel(lang, state.phase)}</FadeText>
          </span>
          {belt && (
            <span className="flex items-center gap-1.5 rounded-full bg-amber-400/15 px-3 py-1 text-amber-200 ring-1 ring-amber-300/30">
              <SeatbeltIcon className="size-4" />
              <FadeText swapKey={`${lang}-belt`}>{t(lang, "seatbeltOn")}</FadeText>
            </span>
          )}
        </div>

        <h1 className="mt-4 flex items-center gap-5 text-[clamp(2rem,3.6vw,3.8rem)] leading-none font-light tracking-tight drop-shadow-[0_2px_12px_rgba(0,0,0,0.6)]">
          <FadeText swapKey={`${lang}-o`}>{cityName(origin, lang)}</FadeText>
          <span className="flex items-center gap-2 text-accent" aria-hidden="true">
            <span className="h-px w-8 bg-gradient-to-r from-white/10 to-white/60" />
            <AirlinerIcon className="size-6 rotate-90 text-white" />
            <span className="h-px w-8 bg-gradient-to-r from-white/60 to-accent" />
          </span>
          <FadeText swapKey={`${lang}-d`}>{cityName(destination, lang)}</FadeText>
        </h1>

        {/* One line even when the clocks squeeze this column on a phone: it may run on below them. */}
        <p className="mt-3 text-sm whitespace-nowrap text-white/60 tabular-nums">
          <span className="font-semibold text-white/80">{origin.iata}</span> {formatClock(plan.departureUnix, origin.timezone)}
          <span className="mx-2 text-white/30">—</span>
          <span className="font-semibold text-white/80">{destination.iata}</span> {formatClock(plan.arrivalUnix, destination.timezone)}
          {arrivalDayOffset !== 0 && (
            <sup className="ml-1 text-accent-soft">
              {arrivalDayOffset > 0 ? `+${arrivalDayOffset}` : arrivalDayOffset}
            </sup>
          )}
        </p>
      </div>

      <div className="flex shrink-0 gap-[2.5vw]">
        <ClockBlock
          lang={lang}
          city={cityName(origin, lang)}
          time={formatClock(now, origin.timezone)}
          label={`${t(lang, "localTime")} · ${formatUtcOffset(timeZoneOffsetMinutes(now, origin.timezone))}`}
        />
        <ClockBlock
          lang={lang}
          city={cityName(destination, lang)}
          time={formatClock(now, destination.timezone)}
          label={`${t(lang, "localTime")} · ${formatUtcOffset(timeZoneOffsetMinutes(now, destination.timezone))}`}
        />
      </div>
    </header>
  );
}
