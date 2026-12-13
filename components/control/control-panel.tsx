"use client";

import Link from "next/link";
import { useMemo } from "react";
import { ArrowLeftRight, ArrowUpRight, PlaneTakeoff } from "lucide-react";
import type { Airport } from "@/lib/flight/types";
import { FlightGlobe } from "@/components/map/flight-globe";
import { Disclaimer, MAP_CREDITS } from "@/components/shared/disclaimer";
import { BrandMark } from "@/components/shared/icons";
import { BRAND } from "@/lib/brand";
import { FEATURED_ROUTES, getAirport } from "@/lib/airports/data";
import { createFlightPlan } from "@/lib/flight/plan";
import { getFlightEngine } from "@/lib/flight/engine";
import { useFlightSnapshot } from "@/lib/hooks/use-flight-snapshot";
import { useGeoData } from "@/lib/hooks/use-geo-data";
import { usePlanner, type StartPoint } from "@/lib/hooks/use-planner";
import { useWallClock } from "@/lib/hooks/use-rotation";
import { formatUtcOffset, timeZoneOffsetMinutes, zonedParts, zonedTimeToUnix } from "@/lib/time";
import { AirportPicker } from "./airport-picker";
import { FlightBriefing } from "./flight-briefing";
import { LiveControls } from "./live-controls";

const DISPLAYS = [
  { href: "/", label: "Cabin display" },
  { href: "/crew", label: "Crew panel" },
  { href: "/cockpit", label: "Cockpit companion" },
] as const;

const TIME_PRESETS = [
  { label: "Dawn", time: "06:20" },
  { label: "Midday", time: "12:30" },
  { label: "Dusk", time: "17:10" },
  { label: "Night", time: "22:45" },
] as const;

const START_POINTS: { value: StartPoint; label: string }[] = [
  { value: "boarding", label: "Boarding" },
  { value: "takeoff", label: "Takeoff" },
  { value: "cruise", label: "Cruise" },
];

const NEW_FLIGHT_SPEEDS = [1, 10, 30, 60, 120, 300] as const;

/** Boarding lead the engine uses for "now" departures, see lib/flight/session.ts. */
const NOW_LEAD_SEC = 6 * 60;

const pad2 = (n: number) => String(n).padStart(2, "0");

function localDate(unix: number, timeZone: string): string {
  const p = zonedParts(unix, timeZone);
  return `${p.year}-${pad2(p.month)}-${pad2(p.day)}`;
}

function Segmented<T extends string | number>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: readonly { value: T; label: string }[];
  onChange: (value: T) => void;
}) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-1 rounded-xl bg-white/[0.05] p-1 ring-1 ring-white/10">
      {options.map((option) => (
        <button
          key={String(option.value)}
          type="button"
          aria-pressed={option.value === value}
          onClick={() => onChange(option.value)}
          className={`flex-1 rounded-lg px-3 py-1.5 text-sm whitespace-nowrap transition ${
            option.value === value ? "bg-white font-semibold text-ink" : "text-white/70 hover:bg-white/10"
          }`}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

function FieldLabel({ children, htmlFor }: { children: React.ReactNode; htmlFor?: string }) {
  return (
    <label htmlFor={htmlFor} className="text-[11px] font-semibold tracking-[0.16em] text-white/50 uppercase">
      {children}
    </label>
  );
}

/**
 * The development controller: plan a flight between any two airports, start
 * it, and steer the shared simulation (play, pause, speed, timeline). Every
 * display in this browser follows along. Not an admin dashboard.
 */
export function ControlPanel() {
  const state = useFlightSnapshot(200);
  const geo = useGeoData();
  const [planner, update] = usePlanner();
  const wallNow = useWallClock(15_000);

  const origin = getAirport(planner.origin) ?? null;
  const destination = getAirport(planner.destination) ?? null;
  const sameAirport = origin !== null && destination !== null && origin.iata === destination.iata;

  const date = origin && wallNow !== null ? planner.date || localDate(wallNow, origin.timezone) : planner.date;

  const departureUnix = useMemo(() => {
    if (!origin) return null;
    if (planner.departure === "custom") {
      const [year, month, day] = date.split("-").map(Number);
      const [hour, minute] = planner.time.split(":").map(Number);
      if ([year, month, day, hour, minute].some((n) => !Number.isFinite(n))) return null;
      return zonedTimeToUnix({ year, month, day, hour, minute }, origin.timezone);
    }
    return wallNow === null ? null : Math.round(wallNow / 60) * 60 + NOW_LEAD_SEC;
  }, [origin, planner.departure, planner.time, date, wallNow]);

  const plan = useMemo(() => {
    if (!origin || !destination || sameAirport || departureUnix === null) return null;
    return createFlightPlan({
      origin,
      destination,
      departureUnix,
      flightNumber: planner.flightNumber.trim() || undefined,
    });
  }, [origin, destination, sameAirport, departureUnix, planner.flightNumber]);

  const isLivePlan =
    state.plan !== null &&
    plan !== null &&
    state.plan.origin.iata === plan.origin.iata &&
    state.plan.destination.iata === plan.destination.iata;

  const preview = useMemo(
    () => (origin && destination && !sameAirport ? { origin, destination } : null),
    [origin, destination, sameAirport],
  );

  const startFlight = () => {
    if (!origin || !destination || !plan) return;
    const p = plan.profile;
    const elapsedSec =
      planner.startAt === "takeoff" ? p.takeoffSec - 40 : planner.startAt === "cruise" ? p.topOfClimbSec + 60 : 0;
    getFlightEngine().start(origin, destination, {
      departureUnix: planner.departure === "custom" ? plan.departureUnix : undefined,
      flightNumber: planner.flightNumber.trim() || undefined,
      speed: planner.speed,
      elapsedSec,
    });
  };

  const pick = (key: "origin" | "destination") => (airport: Airport) => update({ [key]: airport.iata });

  return (
    <main className="min-h-screen bg-[radial-gradient(ellipse_at_top,#0d1a33_0%,#03050a_60%)] text-white">
      <header className="flex flex-wrap items-center justify-between gap-4 px-6 py-5 lg:px-10">
        <div className="flex items-center gap-3">
          <BrandMark className="size-9" />
          <div>
            <div className="text-lg leading-tight font-light">{BRAND.productName}</div>
            <div className="text-[11px] tracking-[0.2em] text-white/45 uppercase">Flight control</div>
          </div>
        </div>
        <nav className="flex flex-wrap items-center gap-2 text-sm" aria-label="Displays">
          {DISPLAYS.map((d) => (
            <a
              key={d.href}
              href={d.href}
              target="_blank"
              rel="noopener"
              className="flex items-center gap-1.5 rounded-full bg-white/[0.06] px-3.5 py-1.5 text-white/80 ring-1 ring-white/10 transition hover:bg-white/15 hover:text-white"
            >
              {d.label}
              <ArrowUpRight className="size-3.5 text-white/45" />
            </a>
          ))}
          <Link href="/about" className="px-3 py-1.5 text-white/55 transition hover:text-white">
            About
          </Link>
        </nav>
      </header>

      <div className="grid gap-6 px-6 pb-8 lg:grid-cols-[minmax(360px,440px)_1fr] lg:px-10">
        <div className="space-y-6 lg:sticky lg:top-6 lg:self-start">
          <section className="space-y-5 rounded-2xl bg-white/[0.04] p-5 ring-1 ring-white/10">
            <h1 className="text-xl font-light">Plan a flight</h1>

            <div className="relative space-y-3">
              <AirportPicker label="From" value={origin} onChange={pick("origin")} />
              <button
                type="button"
                aria-label="Swap origin and destination"
                title="Swap"
                onClick={() => update({ origin: planner.destination, destination: planner.origin })}
                className="absolute top-[4.6rem] right-4 z-10 flex size-8 items-center justify-center rounded-full bg-[#101a2e] text-white/70 ring-1 ring-white/15 transition hover:text-white hover:ring-accent/60"
              >
                <ArrowLeftRight className="size-4 rotate-90" />
              </button>
              <AirportPicker label="To" value={destination} onChange={pick("destination")} />
              {sameAirport && <p className="text-sm text-amber-300">Origin and destination must differ.</p>}
            </div>

            <div>
              <FieldLabel>Featured routes</FieldLabel>
              <div className="mt-2 grid grid-cols-3 gap-1.5">
                {FEATURED_ROUTES.map((route) => {
                  const active = planner.origin === route.from && planner.destination === route.to;
                  return (
                    <button
                      key={`${route.from}-${route.to}`}
                      type="button"
                      title={route.note}
                      aria-pressed={active}
                      onClick={() => update({ origin: route.from, destination: route.to })}
                      className={`rounded-lg px-2 py-1.5 text-left text-xs ring-1 transition ${
                        active ? "bg-accent/20 text-white ring-accent/60" : "bg-white/[0.04] text-white/70 ring-white/10 hover:bg-white/10"
                      }`}
                    >
                      <span className="font-mono font-semibold">
                        {route.from}–{route.to}
                      </span>
                      <span className="block truncate text-[11px] text-white/45">{getAirport(route.to)?.city}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2">
              <FieldLabel>Departure (off-block)</FieldLabel>
              <Segmented
                label="Departure"
                value={planner.departure}
                options={[
                  { value: "now", label: "Now" },
                  { value: "custom", label: "Pick a time" },
                ]}
                onChange={(departure) => update({ departure })}
              />
              {planner.departure === "custom" && origin && (
                <div className="space-y-2">
                  <div className="flex gap-2">
                    <input
                      type="date"
                      aria-label="Departure date (local)"
                      value={date}
                      onChange={(event) => update({ date: event.target.value })}
                      className="min-w-0 flex-1 rounded-lg bg-white/[0.06] px-3 py-2 text-sm ring-1 ring-white/10 [color-scheme:dark] focus:ring-accent/70 focus:outline-none"
                    />
                    <input
                      type="time"
                      aria-label="Departure time (local)"
                      value={planner.time}
                      onChange={(event) => update({ time: event.target.value })}
                      className="w-28 rounded-lg bg-white/[0.06] px-3 py-2 text-sm ring-1 ring-white/10 [color-scheme:dark] focus:ring-accent/70 focus:outline-none"
                    />
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {TIME_PRESETS.map((preset) => (
                      <button
                        key={preset.label}
                        type="button"
                        onClick={() => update({ time: preset.time })}
                        className={`rounded-full px-2.5 py-1 text-xs ring-1 transition ${
                          planner.time === preset.time
                            ? "bg-white/15 text-white ring-white/30"
                            : "bg-white/[0.04] text-white/60 ring-white/10 hover:bg-white/10"
                        }`}
                      >
                        {preset.label} {preset.time}
                      </button>
                    ))}
                    <span className="text-xs text-white/40">
                      local time {origin.iata},{" "}
                      {departureUnix !== null && formatUtcOffset(timeZoneOffsetMinutes(departureUnix, origin.timezone))}
                    </span>
                  </div>
                </div>
              )}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-2">
                <FieldLabel htmlFor="flight-number">Flight number</FieldLabel>
                <input
                  id="flight-number"
                  value={planner.flightNumber}
                  placeholder={plan?.flightNumber ?? `${BRAND.airlineDesignator} 000`}
                  onChange={(event) => update({ flightNumber: event.target.value.toUpperCase().slice(0, 8) })}
                  className="w-full rounded-lg bg-white/[0.06] px-3 py-2 font-mono text-sm ring-1 ring-white/10 placeholder:text-white/35 focus:ring-accent/70 focus:outline-none"
                />
              </div>
              <div className="space-y-2">
                <FieldLabel htmlFor="sim-speed">Speed</FieldLabel>
                <select
                  id="sim-speed"
                  value={planner.speed}
                  onChange={(event) => update({ speed: Number(event.target.value) })}
                  className="w-full rounded-lg bg-white/[0.06] px-3 py-2 text-sm ring-1 ring-white/10 [color-scheme:dark] focus:ring-accent/70 focus:outline-none"
                >
                  {NEW_FLIGHT_SPEEDS.map((speed) => (
                    <option key={speed} value={speed}>
                      {speed}× {speed === 1 ? "(real time)" : ""}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="space-y-2">
              <FieldLabel>Start at</FieldLabel>
              <Segmented label="Start at" value={planner.startAt} options={START_POINTS} onChange={(startAt) => update({ startAt })} />
            </div>

            <button
              type="button"
              disabled={!plan}
              onClick={startFlight}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-accent px-5 py-3.5 font-semibold text-white shadow-lg shadow-accent/25 transition hover:bg-accent-soft disabled:cursor-not-allowed disabled:opacity-40"
            >
              <PlaneTakeoff className="size-5" />
              {state.plan ? "Start new flight" : "Start flight"}
            </button>
            <p className="text-xs leading-relaxed text-white/40">
              Every display open in this browser — other tabs and windows included — follows the flight automatically.
            </p>
          </section>
        </div>

        <div className="space-y-6">
          <div className="relative h-[min(56vh,620px)] min-h-[360px] overflow-hidden rounded-2xl bg-black ring-1 ring-white/10">
            <FlightGlobe lang="en" camera="auto" preview={preview} className="absolute inset-0" />
            <div className="pointer-events-none absolute top-4 left-4 rounded-full bg-black/50 px-3 py-1 text-xs text-white/75 ring-1 ring-white/10 backdrop-blur">
              {state.plan ? "Live" : preview ? "Route preview" : "No route"}
            </div>
          </div>

          {state.plan ? (
            <LiveControls state={state} />
          ) : (
            <section className="rounded-2xl border border-dashed border-white/15 p-6 text-sm text-white/55">
              No flight is running. Pick a route and press <span className="text-white">Start flight</span> — the
              timeline, speed and jump controls appear here.
            </section>
          )}

          {plan && <FlightBriefing plan={plan} geo={geo} planned={!isLivePlan} />}
        </div>
      </div>

      <footer className="flex flex-wrap items-center justify-between gap-3 px-6 pb-6 text-[11px] text-white/35 lg:px-10">
        <Disclaimer />
        <span>{MAP_CREDITS}</span>
      </footer>
    </main>
  );
}
