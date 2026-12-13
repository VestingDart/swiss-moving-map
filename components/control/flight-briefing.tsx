"use client";

import { useMemo } from "react";
import { Moon, Sun, Sunrise, Sunset } from "lucide-react";
import type { FlightPlan } from "@/lib/flight/plan";
import type { GeoData } from "@/lib/hooks/use-geo-data";
import { sunEventsForFlight } from "@/lib/flight/sun-events";
import { subsolarPoint, solarElevationDeg } from "@/lib/flight/sun";
import { overflownAreas } from "@/lib/geo/areas";
import { formatNumber } from "@/lib/i18n";
import { flightLevel } from "@/lib/units";
import { calendarDayOffset, formatClock, formatDuration, formatUtcClock, formatUtcOffset, timeZoneOffsetMinutes } from "@/lib/time";

interface Props {
  plan: FlightPlan;
  geo: GeoData | null;
  /** The plan is not the flight that is running (or no flight is running). */
  planned: boolean;
}

function Fact({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-[10px] font-semibold tracking-[0.16em] text-white/45 uppercase">{label}</dt>
      <dd className="mt-1 truncate text-lg leading-tight font-semibold tabular-nums">{value}</dd>
      {sub && <dd className="truncate text-xs text-white/45">{sub}</dd>}
    </div>
  );
}

/** What the planned flight will look like: times, profile, daylight and the countries below. */
export function FlightBriefing({ plan, geo, planned }: Props) {
  const { origin, destination, profile } = plan;
  const sunEvents = useMemo(() => sunEventsForFlight(plan), [plan]);
  const areas = useMemo(
    () => (geo ? overflownAreas(geo.areas, origin.position, destination.position, 25, 60) : []),
    [geo, origin, destination],
  );
  const dayOffset = calendarDayOffset(plan.departureUnix, origin.timezone, plan.arrivalUnix, destination.timezone);
  const departsInDaylight = solarElevationDeg(origin.position, subsolarPoint(plan.departureUnix)) > -0.833;
  const wind = Math.round(plan.windComponentKts);
  const [maker, ...modelParts] = plan.aircraft.type.split(" ");
  const model = modelParts.join(" ") || maker;

  return (
    <section className="rounded-2xl bg-white/[0.04] p-5 ring-1 ring-white/10">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-[11px] font-semibold tracking-[0.16em] text-white/50 uppercase">
          Briefing · {planned ? "planned flight" : "current flight"}
        </h2>
        <span className="font-mono text-sm text-white/60">{plan.flightNumber}</span>
      </div>

      <div className="mt-4 grid grid-cols-[1fr_auto_1fr] items-center gap-3">
        <div>
          <div className="text-3xl font-light tabular-nums">{formatClock(plan.departureUnix, origin.timezone)}</div>
          <div className="mt-0.5 text-xs text-white/50">
            {origin.iata} · {formatUtcOffset(timeZoneOffsetMinutes(plan.departureUnix, origin.timezone))}
          </div>
        </div>
        <div className="flex flex-col items-center text-xs text-white/50">
          <span className="tabular-nums">{formatDuration(profile.onBlockSec - profile.offBlockSec)}</span>
          <span className="my-1 h-px w-16 bg-gradient-to-r from-white/20 via-accent to-white/20" />
          <span>block</span>
        </div>
        <div className="text-right">
          <div className="text-3xl font-light tabular-nums">
            {formatClock(plan.arrivalUnix, destination.timezone)}
            {dayOffset !== 0 && (
              <sup className="ml-0.5 text-sm text-accent-soft">{dayOffset > 0 ? `+${dayOffset}` : dayOffset}</sup>
            )}
          </div>
          <div className="mt-0.5 text-xs text-white/50">
            {destination.iata} · {formatUtcOffset(timeZoneOffsetMinutes(plan.arrivalUnix, destination.timezone))}
          </div>
        </div>
      </div>

      <dl className="mt-5 grid grid-cols-3 gap-x-4 gap-y-4 border-t border-white/10 pt-4">
        <Fact label="Distance" value={`${formatNumber("en", Math.round(plan.distanceKm))} km`} sub={`${formatNumber("en", Math.round(plan.distanceKm / 1.852))} nm`} />
        <Fact label="Flight time" value={formatDuration(profile.landingSec - profile.takeoffSec)} />
        <Fact label="Aircraft" value={model} sub={maker} />
        <Fact label="Cruise" value={flightLevel(profile.cruiseAltitudeFt)} sub={`M${plan.aircraft.cruiseMach.toFixed(2)}`} />
        <Fact label="Cruise speed" value={`${Math.round(profile.cruiseGsKts)} kt`} sub="GS" />
        <Fact label={wind >= 0 ? "Tailwind" : "Headwind"} value={`${Math.abs(wind)} kt`} sub="avg" />
      </dl>

      <div className="mt-5 border-t border-white/10 pt-4">
        <div className="text-[10px] font-semibold tracking-[0.16em] text-white/45 uppercase">Daylight</div>
        <ul className="mt-2 space-y-1.5 text-sm">
          <li className="flex items-center gap-2 text-white/70">
            {departsInDaylight ? <Sun className="size-4 text-amber-300" /> : <Moon className="size-4 text-indigo-300" />}
            Departs in {departsInDaylight ? "daylight" : "darkness"}
          </li>
          {sunEvents.map((event) => (
            <li key={event.elapsedSec} className="flex items-center gap-2 text-white/85">
              {event.type === "sunrise" ? (
                <Sunrise className="size-4 text-amber-300" />
              ) : (
                <Sunset className="size-4 text-orange-300" />
              )}
              <span className="capitalize">{event.type}</span>
              <span className="text-white/45">
                {formatUtcClock(event.unix)} UTC · {formatDuration(event.elapsedSec - profile.offBlockSec)} after off-block
              </span>
            </li>
          ))}
        </ul>
      </div>

      {areas.length > 0 && (
        <div className="mt-5 border-t border-white/10 pt-4">
          <div className="text-[10px] font-semibold tracking-[0.16em] text-white/45 uppercase">Overflies</div>
          <p className="mt-2 text-sm leading-relaxed text-white/75">
            {areas.map((a, i) => (
              <span key={`${a.area.names.n}-${a.startKm}`}>
                {i > 0 && <span className="mx-1.5 text-white/25">›</span>}
                <span className={a.area.kind === "country" ? "text-white/85" : "text-sky-200/80 italic"}>{a.area.names.n}</span>
              </span>
            ))}
          </p>
        </div>
      )}
    </section>
  );
}
