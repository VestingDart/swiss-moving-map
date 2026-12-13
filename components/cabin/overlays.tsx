"use client";

import Link from "next/link";
import { motion } from "framer-motion";
import type { Lang } from "@/lib/flight/types";
import type { FlightStoreState } from "@/lib/stores/flight-store";
import type { UnitSystem } from "@/lib/units";
import { BRAND } from "@/lib/brand";
import { cityName, getAirport } from "@/lib/airports/data";
import { LOCALES, t, type MessageKey } from "@/lib/i18n";
import { distance, formatQuantity } from "@/lib/units";
import { formatClock, formatDate, formatDuration, formatUtcClock } from "@/lib/time";
import { useWallClock } from "@/lib/hooks/use-rotation";
import { FadeText } from "@/components/shared/fade-text";
import { BrandMark } from "@/components/shared/icons";

const panel = "rounded-3xl bg-black/50 shadow-2xl shadow-black/50 ring-1 ring-white/10 backdrop-blur-2xl";

const enter = {
  initial: { opacity: 0, y: 16 },
  animate: { opacity: 1, y: 0 },
  exit: { opacity: 0, y: -12 },
  transition: { duration: 0.7, ease: [0.22, 1, 0.36, 1] as const },
};

/** Right-hand column shared with the info panel, so the globe keeps the same free area. */
const column =
  "pointer-events-none absolute inset-x-4 top-[24vh] z-20 mx-auto max-w-md lg:inset-x-auto lg:top-[21vh] lg:right-[3vw] lg:mx-0 lg:w-[min(390px,27vw)] lg:max-w-none";

function Caps({ lang, k, vars }: { lang: Lang; k: MessageKey; vars?: Record<string, string | number> }) {
  const text = t(lang, k, vars);
  return (
    <span className="text-[11px] font-semibold tracking-[0.2em] text-white/55 uppercase">
      <FadeText swapKey={`${lang}-${text}`}>{text}</FadeText>
    </span>
  );
}

/** No flight loaded: the live Earth is the screen, with the product title beside it. */
export function IdleOverlay({ lang }: { lang: Lang }) {
  const now = useWallClock(1000);
  const zurich = getAirport("ZRH");
  return (
    <motion.div {...enter} className="pointer-events-none absolute inset-0 z-20">
      <div className="absolute top-[8vh] left-[4vw] max-w-[min(32rem,40vw)]">
        <BrandMark className="size-12" />
        <h1 className="mt-7 text-[clamp(2.4rem,4.2vw,4.6rem)] leading-[1.02] font-extralight tracking-tight">
          {BRAND.productName}
        </h1>
        <p className="mt-4 text-xs font-medium tracking-[0.32em] text-white/55 uppercase">{BRAND.productTagline}</p>
        <div className="mt-8 h-px w-16 bg-accent" />
        <p className="mt-6 flex items-center gap-2.5 text-sm text-white/70">
          <span className="relative flex size-2">
            <span className="absolute inline-flex size-full animate-ping rounded-full bg-accent/70" />
            <span className="relative inline-flex size-2 rounded-full bg-accent" />
          </span>
          <FadeText swapKey={`${lang}-live`}>{t(lang, "liveEarth")}</FadeText>
        </p>
      </div>

      {now !== null && (
        <div className="absolute top-[8vh] right-[4vw] hidden gap-[3vw] text-right md:flex">
          {zurich && (
            <div>
              <Caps lang={lang} k="localTimeIn" vars={{ city: cityName(zurich, lang) }} />
              <div className="mt-2 text-[clamp(1.8rem,2.6vw,2.8rem)] leading-none font-extralight tabular-nums">
                {formatClock(now, zurich.timezone)}
              </div>
            </div>
          )}
          <div>
            <span className="text-[11px] font-semibold tracking-[0.2em] text-white/55 uppercase">UTC</span>
            <div className="mt-2 text-[clamp(1.8rem,2.6vw,2.8rem)] leading-none font-extralight text-white/70 tabular-nums">
              {formatUtcClock(now)}
            </div>
          </div>
        </div>
      )}

      <div className="pointer-events-auto absolute bottom-[10vh] left-[4vw] max-w-[min(32rem,80vw)]">
        <p className="text-2xl font-light">
          <FadeText swapKey={`${lang}-nf`}>{t(lang, "noFlight")}</FadeText>
        </p>
        <p className="mt-1 text-white/60">
          <FadeText swapKey={`${lang}-nfh`}>{t(lang, "noFlightHint")}</FadeText>
        </p>
        <div className="mt-6 flex flex-wrap gap-3 text-sm">
          <Link
            href="/control"
            className="rounded-full bg-accent px-5 py-2.5 font-semibold text-white shadow-lg shadow-accent/30 transition hover:bg-accent-soft"
          >
            {t(lang, "openControl")}
          </Link>
          <Link
            href="/about"
            className="rounded-full bg-white/10 px-5 py-2.5 text-white/85 ring-1 ring-white/15 backdrop-blur transition hover:bg-white/15"
          >
            {t(lang, "about")}
          </Link>
        </div>
      </div>
    </motion.div>
  );
}

function FactRow({ lang, k, value, sub }: { lang: Lang; k: MessageKey; value: string; sub?: string }) {
  return (
    <div className="flex items-baseline justify-between gap-4 border-t border-white/10 py-3 first:border-t-0">
      <span className="text-sm text-white/60">
        <FadeText swapKey={`${lang}-${k}`}>{t(lang, k)}</FadeText>
      </span>
      <span className="text-right">
        <span className="text-xl font-semibold tabular-nums">{value}</span>
        {sub && <span className="ml-1.5 text-xs text-white/50">{sub}</span>}
      </span>
    </div>
  );
}

/** Boarding: "Welcome aboard" in the four languages, with the flight at a glance. */
export function WelcomeOverlay({ state, lang, units }: { state: FlightStoreState; lang: Lang; units: UnitSystem }) {
  const { plan } = state;
  if (!plan) return null;
  const { origin, destination } = plan;
  return (
    <motion.aside {...enter} className={column}>
      <div className={`${panel} p-7`}>
        <div className="flex items-center gap-2.5">
          <span className="relative flex size-2">
            <span className="absolute inline-flex size-full animate-ping rounded-full bg-emerald-400/70" />
            <span className="relative inline-flex size-2 rounded-full bg-emerald-400" />
          </span>
          <Caps lang={lang} k="boardingInProgress" />
        </div>
        <h2 className="mt-5 text-[clamp(2rem,2.9vw,3.1rem)] leading-[1.05] font-light tracking-tight">
          <FadeText swapKey={`${lang}-welcome`}>{t(lang, "welcomeAboard")}</FadeText>
        </h2>
        <p className="mt-3 text-white/65">
          <FadeText swapKey={`${lang}-route`}>
            {plan.flightNumber} · {cityName(origin, lang)} – {cityName(destination, lang)}
          </FadeText>
        </p>
        <div className="mt-6">
          <FactRow lang={lang} k="scheduledDeparture" value={formatClock(plan.departureUnix, origin.timezone)} sub={origin.iata} />
          <FactRow lang={lang} k="flightTime" value={formatDuration(plan.profile.landingSec - plan.profile.takeoffSec)} />
          <FactRow lang={lang} k="estimatedArrival" value={formatClock(plan.arrivalUnix, destination.timezone)} sub={destination.iata} />
          <FactRow lang={lang} k="distanceToDestination" value={formatQuantity(distance(lang, plan.distanceKm, units))} />
          <FactRow lang={lang} k="aircraft" value={plan.aircraft.type} />
        </div>
      </div>
    </motion.aside>
  );
}

/** After landing: welcome to the destination, local time and date. */
export function ArrivalOverlay({ state, lang }: { state: FlightStoreState; lang: Lang }) {
  const { plan } = state;
  if (!plan) return null;
  const { destination } = plan;
  const now = state.simTimeUnix ?? plan.arrivalUnix;
  return (
    <motion.aside {...enter} className={column}>
      <div className={`${panel} p-7`}>
        <Caps lang={lang} k="landedAt" vars={{ time: formatClock(plan.landingUnix, destination.timezone) }} />
        <h2 className="mt-5 text-[clamp(2rem,2.9vw,3.1rem)] leading-[1.05] font-light tracking-tight">
          <FadeText swapKey={`${lang}-welcome-to`}>{t(lang, "welcomeTo", { city: cityName(destination, lang) })}</FadeText>
        </h2>
        <div className="mt-7 border-t border-white/10 pt-6">
          <Caps lang={lang} k="localTime" />
          <div className="mt-2 text-6xl leading-none font-extralight tabular-nums">{formatClock(now, destination.timezone)}</div>
          <div className="mt-2 text-sm text-white/60">{formatDate(now, destination.timezone, LOCALES[lang])}</div>
        </div>
        <p className="mt-7 border-t border-white/10 pt-5 text-white/75">
          <FadeText swapKey={`${lang}-thanks`}>{t(lang, "thankYou")}</FadeText>
        </p>
      </div>
    </motion.aside>
  );
}
