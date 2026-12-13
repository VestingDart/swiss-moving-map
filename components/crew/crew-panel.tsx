"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ArrowRight, Earth, Map as MapIcon, MapPin, Navigation, Sunrise, Sunset, type LucideIcon } from "lucide-react";
import type { FlightPlan } from "@/lib/flight/plan";
import { useFlightStore, type FlightStoreState } from "@/lib/stores/flight-store";
import type { CameraSetting } from "@/lib/map/camera";
import { FlightGlobe } from "@/components/map/flight-globe";
import { Disclaimer, MAP_CREDITS } from "@/components/shared/disclaimer";
import { BrandMark, SeatbeltIcon } from "@/components/shared/icons";
import { BRAND } from "@/lib/brand";
import {
  activeBlock,
  buildCabinSchedule,
  lightingScenes,
  seatbeltAt,
  type CabinSchedule,
  type LightingSegment,
} from "@/lib/flight/cabin-schedule";
import { sunAlongFlight, sunEventsForFlight, sunMarginAt, type SunEvent } from "@/lib/flight/sun-events";
import { useFlightSnapshot } from "@/lib/hooks/use-flight-snapshot";
import { useGeoData } from "@/lib/hooks/use-geo-data";
import { areaName, areaNear } from "@/lib/geo/areas";
import { useWallClock } from "@/lib/hooks/use-rotation";
import { formatNumber, phaseLabel } from "@/lib/i18n";
import { altitude, distance, formatQuantity, ftToM, speed, temperature } from "@/lib/units";
import {
  calendarDayOffset,
  formatClock,
  formatDate,
  formatDuration,
  formatUtcClock,
  formatUtcOffset,
  timeZoneOffsetMinutes,
} from "@/lib/time";
import { skyColor } from "@/components/shared/sky";
import { CrewTimeline } from "./crew-timeline";
import {
  blockIcon,
  blockLabel,
  MILESTONE_ICON,
  MILESTONE_LABEL,
  SCENE_COLOR,
  SCENE_LABEL,
} from "./crew-labels";

// ── Agenda: everything that happens during the flight, in order ─────────────

type AgendaTone = "announcement" | "check" | "sign" | "flight" | "service" | "crew" | "sun";

interface AgendaItem {
  key: string;
  atSec: number;
  label: string;
  detail?: string;
  Icon: LucideIcon;
  tone: AgendaTone;
}

const TONE: Record<AgendaTone, string> = {
  announcement: "bg-sky-400/15 text-sky-200",
  check: "bg-emerald-400/15 text-emerald-200",
  sign: "bg-amber-400/20 text-amber-200",
  flight: "bg-white/10 text-white",
  service: "bg-rose-400/20 text-rose-100",
  crew: "bg-violet-400/20 text-violet-100",
  sun: "bg-orange-400/15 text-orange-200",
};

function buildAgenda(plan: FlightPlan, schedule: CabinSchedule, sunEvents: SunEvent[]): AgendaItem[] {
  const utc = (sec: number) => `${formatUtcClock(plan.timelineStartUnix + sec)} UTC`;
  const items: AgendaItem[] = [
    ...schedule.milestones.map((m) => ({
      key: m.id,
      atSec: m.atSec,
      label: MILESTONE_LABEL[m.id],
      Icon: MILESTONE_ICON[m.id],
      tone: m.kind,
    })),
    ...schedule.blocks.map((b) => ({
      key: b.id,
      atSec: b.startSec,
      label: blockLabel(b),
      detail: `${formatDuration(b.endSec - b.startSec)}, until ${utc(b.endSec)}`,
      Icon: blockIcon(b),
      tone: (b.lane === "crew" ? "crew" : "service") as AgendaTone,
    })),
    ...sunEvents.map((e) => ({
      key: `sun-${e.elapsedSec}`,
      atSec: e.elapsedSec,
      label: e.type === "sunrise" ? "Sunrise at the aircraft" : "Sunset at the aircraft",
      Icon: e.type === "sunrise" ? Sunrise : Sunset,
      tone: "sun" as const,
    })),
  ];
  return items.sort((a, b) => a.atSec - b.atSec);
}

// ── Small building blocks ────────────────────────────────────────────────────

function Card({ title, aside, className = "", children }: { title?: string; aside?: ReactNode; className?: string; children: ReactNode }) {
  return (
    <section className={`min-w-0 rounded-2xl bg-white/[0.035] p-5 ring-1 ring-white/[0.08] ${className}`}>
      {(title || aside) && (
        <div className="mb-4 flex items-center justify-between gap-3">
          {title && <h2 className="text-[11px] font-semibold tracking-[0.18em] text-white/50 uppercase">{title}</h2>}
          {aside}
        </div>
      )}
      {children}
    </section>
  );
}

function Label({ children }: { children: ReactNode }) {
  return <div className="text-[11px] font-semibold tracking-[0.16em] text-white/45 uppercase">{children}</div>;
}

function Clock({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="text-right">
      <div className="text-[10px] font-semibold tracking-[0.16em] text-white/40 uppercase">{label}</div>
      <div className="text-xl font-semibold tabular-nums">{value}</div>
      {sub && <div className="text-[10px] text-white/35 tabular-nums">{sub}</div>}
    </div>
  );
}

function Countdown({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div>
      <Label>{label}</Label>
      <div className="mt-1 text-lg font-semibold tabular-nums">{value}</div>
      {sub && <div className="text-xs text-white/45 tabular-nums">{sub}</div>}
    </div>
  );
}

const fromNow = (sec: number) => (sec < 30 ? "now" : `in ${formatDuration(sec)}`);

// ── Header ───────────────────────────────────────────────────────────────────

function Header({ state, wall }: { state: FlightStoreState; wall: number | null }) {
  const plan = state.plan;
  const now = state.simTimeUnix ?? wall;
  return (
    <header className="mx-auto flex max-w-[1680px] flex-wrap items-center justify-between gap-x-8 gap-y-4 px-[clamp(1rem,2.5vw,2.5rem)] py-5">
      <div className="flex items-center gap-3">
        <BrandMark className="size-9" />
        <div>
          <div className="text-lg leading-tight font-semibold">Crew panel</div>
          <div className="text-[10px] font-semibold tracking-[0.2em] text-white/40 uppercase">
            Cabin operations · {BRAND.productName}
          </div>
        </div>
      </div>

      {plan && (
        <div className="flex items-center gap-4 rounded-full bg-white/[0.05] py-2 pr-5 pl-2 ring-1 ring-white/10">
          <span className="rounded-full bg-accent px-3 py-1 text-sm font-semibold tracking-wide">{plan.flightNumber}</span>
          <span className="text-base font-semibold tracking-wide">
            {plan.origin.iata} <ArrowRight className="mb-0.5 inline size-4 text-white/50" aria-hidden="true" />{" "}
            {plan.destination.iata}
          </span>
          <span className="hidden text-sm text-white/50 sm:inline">{plan.aircraft.type}</span>
        </div>
      )}

      {now !== null && (
        <div className="flex items-center gap-6">
          <Clock label="UTC" value={formatUtcClock(now)} />
          {plan && (
            <>
              <Clock label={plan.origin.iata} value={formatClock(now, plan.origin.timezone)} sub={plan.origin.city} />
              <Clock
                label={plan.destination.iata}
                value={formatClock(now, plan.destination.timezone)}
                sub={plan.destination.city}
              />
            </>
          )}
        </div>
      )}
    </header>
  );
}

// ── Now ─────────────────────────────────────────────────────────────────────

function NowCard({
  state,
  plan,
  schedule,
  agenda,
}: {
  state: FlightStoreState;
  plan: FlightPlan;
  schedule: CabinSchedule;
  agenda: AgendaItem[];
}) {
  const t = state.elapsedSec;
  const { profile } = plan;
  const utc = (sec: number) => `${formatUtcClock(plan.timelineStartUnix + sec)} UTC`;
  const arrived = state.status === "arrived";

  const belt = seatbeltAt(plan, t);
  const beltInterval = schedule.seatbelt.find((i) => i.startSec <= t && t < i.endSec);
  const nextBeltOn = schedule.seatbelt.find((i) => i.startSec > t);
  const beltSub = belt
    ? beltInterval && beltInterval.endSec < profile.totalSec
      ? `off ${fromNow(beltInterval.endSec - t)} · ${utc(beltInterval.endSec)}`
      : "on until the gate"
    : nextBeltOn
      ? `on ${fromNow(nextBeltOn.startSec - t)} · ${utc(nextBeltOn.startSec)}`
      : "off";

  const service = activeBlock(schedule, t, "service");
  const crewRest = activeBlock(schedule, t, "crew");
  const next = agenda.find((item) => item.atSec > t);

  const alt = altitude("en", state.altitudeFt, "imperial");
  const onGround = state.phase === "AT_GATE" || state.phase === "TAXI_OUT" || state.phase === "TAXI_IN";
  const arrivalDay = calendarDayOffset(plan.departureUnix, plan.origin.timezone, plan.arrivalUnix, plan.destination.timezone);

  return (
    <Card className="h-full">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Label>Flight phase</Label>
          <div className="mt-1 text-[clamp(1.8rem,3.2vw,2.6rem)] leading-tight font-semibold tracking-tight">
            {arrived ? "Arrived at the gate" : phaseLabel("en", state.phase)}
          </div>
          <div className="mt-1 text-sm text-white/55 tabular-nums">
            {onGround
              ? `${plan.origin.city} → ${plan.destination.city}`
              : `${formatQuantity(alt)} · ${formatNumber("en", Math.round(ftToM(state.altitudeFt) / 10) * 10)}\u00a0m · ${formatQuantity(speed("en", state.groundSpeedKts, "metric"))} · outside ${formatQuantity(temperature("en", state.outsideAirTempC, "metric"))}`}
          </div>
        </div>

        <div
          className={`flex items-center gap-3 rounded-2xl px-4 py-3 transition-colors ${
            belt ? "bg-amber-400 text-black shadow-[0_0_30px_rgb(251_191_36/0.35)]" : "bg-white/[0.05] text-white ring-1 ring-white/10"
          }`}
          role="status"
          aria-label={`Seat-belt sign ${belt ? "on" : "off"}`}
        >
          <SeatbeltIcon className="size-9" />
          <div>
            <div className={`text-[10px] font-bold tracking-[0.18em] uppercase ${belt ? "text-black/60" : "text-white/45"}`}>
              Seat belts
            </div>
            <div className="text-2xl leading-none font-bold">{belt ? "ON" : "OFF"}</div>
            <div className={`mt-1 text-[11px] tabular-nums ${belt ? "text-black/65" : "text-white/45"}`}>{beltSub}</div>
          </div>
        </div>
      </div>

      <div className="mt-6 grid gap-3 sm:grid-cols-2">
        <div className="rounded-xl bg-white/[0.04] p-4 ring-1 ring-white/[0.06]">
          <Label>In progress</Label>
          {service || crewRest ? (
            <div className="mt-2 space-y-3">
              {[service, crewRest].map((block) => {
                if (!block) return null;
                const Icon = blockIcon(block);
                const done = (t - block.startSec) / (block.endSec - block.startSec);
                return (
                  <div key={block.id}>
                    <div className="flex items-center gap-2 text-base font-semibold">
                      <Icon className="size-4 text-white/60" aria-hidden="true" />
                      {blockLabel(block)}
                    </div>
                    <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/10">
                      <div
                        className={`h-full rounded-full ${
                          block.lane === "crew" ? "bg-violet-300" : block.id === "rest" ? "bg-indigo-300" : "bg-rose-300"
                        }`}
                        style={{ width: `${Math.round(done * 100)}%` }}
                      />
                    </div>
                    <div className="mt-1 text-xs text-white/50 tabular-nums">
                      {formatDuration(block.endSec - t)} left · until {utc(block.endSec)}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="mt-2 text-base text-white/55">
              {arrived
                ? "Disembarkation"
                : t < profile.offBlockSec
                  ? "Boarding"
                  : t < (schedule.beltOffSec ?? profile.topOfClimbSec)
                    ? "Crew seated"
                    : t >= (schedule.beltOnSec ?? profile.topOfDescentSec)
                      ? "Cabin secured · crew seated"
                      : "No service in progress"}
            </div>
          )}
        </div>

        <div className="rounded-xl bg-white/[0.04] p-4 ring-1 ring-white/[0.06]">
          <Label>Next</Label>
          {next ? (
            <div className="mt-2">
              <div className="flex items-center gap-2 text-base font-semibold">
                <next.Icon className="size-4 text-white/60" aria-hidden="true" />
                {next.label}
              </div>
              <div className="mt-1 text-sm text-white/55 tabular-nums">
                {fromNow(next.atSec - t)} · {utc(next.atSec)}
              </div>
            </div>
          ) : (
            <div className="mt-2 text-base text-white/55">Nothing left on the schedule</div>
          )}
        </div>
      </div>

      <div className="mt-6 grid grid-cols-2 gap-4 border-t border-white/[0.07] pt-5 md:grid-cols-4">
        <Countdown
          label="Top of descent"
          value={t < profile.topOfDescentSec ? fromNow(profile.topOfDescentSec - t) : "passed"}
          sub={utc(profile.topOfDescentSec)}
        />
        <Countdown
          label="Landing"
          value={t < profile.landingSec ? fromNow(profile.landingSec - t) : "landed"}
          sub={utc(profile.landingSec)}
        />
        <Countdown
          label={`Arrival ${plan.destination.iata}`}
          value={`${formatClock(plan.arrivalUnix, plan.destination.timezone)}${arrivalDay ? ` (${arrivalDay > 0 ? "+" : ""}${arrivalDay})` : ""}`}
          sub="local time at the gate"
        />
        <Countdown
          label="Distance to go"
          value={formatQuantity(distance("en", state.distanceRemainingKm, "metric"))}
          sub={`${formatNumber("en", Math.round(state.progressPct))} % flown`}
        />
      </div>
    </Card>
  );
}

// ── Globe ────────────────────────────────────────────────────────────────────

const CAMERAS: { value: CameraSetting; label: string; Icon: LucideIcon }[] = [
  { value: "overview", label: "Route", Icon: MapIcon },
  { value: "follow", label: "Follow", Icon: Navigation },
  { value: "globe", label: "Globe", Icon: Earth },
];

/** Keeps the route clear of the camera buttons and the location chip. */
const GLOBE_INSETS = { top: 0.12, right: 0, bottom: 0.1, left: 0 };

function GlobeCard({ className = "", over }: { className?: string; over?: string | null }) {
  const [camera, setCamera] = useState<CameraSetting>("overview");
  return (
    <section className={`relative min-h-[340px] overflow-hidden rounded-2xl bg-black ring-1 ring-white/[0.08] ${className}`}>
      <FlightGlobe
        lang="en"
        camera={camera}
        variant="crew"
        insets={GLOBE_INSETS}
        className="space-backdrop absolute inset-0"
      />
      <div className="absolute top-3 left-3 flex gap-1 rounded-full bg-black/55 p-1 ring-1 ring-white/10 backdrop-blur">
        {CAMERAS.map(({ value, label, Icon }) => (
          <button
            key={value}
            type="button"
            onClick={() => setCamera(value)}
            aria-pressed={camera === value}
            className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium transition ${
              camera === value ? "bg-white text-black" : "text-white/70 hover:bg-white/10 hover:text-white"
            }`}
          >
            <Icon className="size-3.5" aria-hidden="true" />
            {label}
          </button>
        ))}
      </div>
      {over && (
        <div className="absolute bottom-3 left-3 flex items-center gap-2 rounded-full bg-black/55 px-3 py-1.5 text-xs ring-1 ring-white/10 backdrop-blur">
          <MapPin className="size-3.5 text-accent-soft" aria-hidden="true" />
          <span className="text-white/50">Over</span>
          <span className="font-semibold">{over}</span>
        </div>
      )}
    </section>
  );
}

// ── Upcoming ─────────────────────────────────────────────────────────────────

function UpcomingCard({ plan, agenda, elapsedSec }: { plan: FlightPlan; agenda: AgendaItem[]; elapsedSec: number }) {
  const upcoming = agenda.filter((item) => item.atSec > elapsedSec).slice(0, 7);
  return (
    <Card title="Coming up" className="h-full">
      {upcoming.length === 0 ? (
        <p className="text-sm text-white/50">Everything on the schedule is done. Thank you, crew.</p>
      ) : (
        <ol className="divide-y divide-white/[0.06]">
          {upcoming.map((item, i) => (
            <li key={item.key} className={`flex items-center gap-3 py-2.5 ${i === 0 ? "" : "opacity-85"}`}>
              <span className={`flex size-8 shrink-0 items-center justify-center rounded-full ${TONE[item.tone]}`}>
                <item.Icon className="size-4" aria-hidden="true" />
              </span>
              <div className="min-w-0 flex-1">
                <div className={`truncate text-sm ${i === 0 ? "font-semibold" : "font-medium text-white/85"}`}>{item.label}</div>
                {item.detail && <div className="truncate text-xs text-white/40">{item.detail}</div>}
              </div>
              <div className="shrink-0 text-right tabular-nums">
                <div className="text-sm font-semibold">{formatUtcClock(plan.timelineStartUnix + item.atSec)}</div>
                <div className="text-xs text-white/45">{fromNow(item.atSec - elapsedSec)}</div>
              </div>
            </li>
          ))}
        </ol>
      )}
    </Card>
  );
}

// ── Outside and cabin light ──────────────────────────────────────────────────

function daylightName(sunDeg: number): string {
  if (sunDeg > 6) return "Daylight";
  if (sunDeg > 0) return "Low sun";
  if (sunDeg > -6) return "Twilight";
  return "Night";
}

function lightingAdvice(
  scene: LightingSegment["scene"],
  sunDeg: number,
  nextSun: SunEvent | null,
  sceneEndSec: number,
  plan: FlightPlan,
): string | null {
  switch (scene) {
    case "night":
      if (sunDeg > 0) return "Bright daylight outside — keep the window shades closed while the cabin rests.";
      if (nextSun?.type === "sunrise" && nextSun.elapsedSec < sceneEndSec) {
        return `The sun rises at ${formatUtcClock(nextSun.unix)} UTC, during the rest — keep the shades closed until the wake-up.`;
      }
      return "Night lighting while passengers rest. Keep the galley curtains closed.";
    case "wake-up":
      return "Raise the cabin lights gradually and open the shades before the pre-landing service.";
    case "dining":
      return "Warm dining light during the service.";
    case "takeoff":
    case "landing":
      return sunDeg < 0
        ? `Dark outside: cabin lights dimmed for ${scene === "takeoff" ? "take-off" : "landing"}, so eyes adapt to the dark.`
        : `Cabin lights dimmed for ${scene === "takeoff" ? "take-off" : "landing"}, window shades open.`;
    case "arrival":
      return `Bright light for disembarkation in ${plan.destination.city}.`;
    case "boarding":
      return "Bright, welcoming light while passengers board.";
    default:
      return null;
  }
}

function OutsideCard({
  plan,
  scenes,
  sunEvents,
  elapsedSec,
}: {
  plan: FlightPlan;
  scenes: LightingSegment[];
  sunEvents: SunEvent[];
  elapsedSec: number;
}) {
  const sunDeg = sunMarginAt(plan, elapsedSec);
  const nextSun = sunEvents.find((e) => e.elapsedSec > elapsedSec) ?? null;
  const index = scenes.findIndex((s) => s.startSec <= elapsedSec && elapsedSec < s.endSec);
  const scene = scenes[index === -1 ? scenes.length - 1 : index];
  const nextScene = index >= 0 ? scenes[index + 1] : undefined;
  const advice = lightingAdvice(scene.scene, sunDeg, nextSun, scene.endSec, plan);

  return (
    <Card title="Outside & cabin light">
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="flex items-center gap-3">
          <span
            className="size-11 shrink-0 rounded-full ring-1 ring-white/20"
            style={{ background: `radial-gradient(circle at 35% 30%, ${skyColor(sunDeg + 6)}, ${skyColor(sunDeg)})` }}
          />
          <div>
            <Label>Outside</Label>
            <div className="text-base font-semibold">{daylightName(sunDeg)}</div>
            <div className="text-xs text-white/45 tabular-nums">
              Sun {sunDeg >= 0 ? `${Math.round(sunDeg)}° above` : `${Math.round(-sunDeg)}° below`} the horizon
            </div>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <span className="size-11 shrink-0 rounded-full ring-1 ring-white/20" style={{ background: SCENE_COLOR[scene.scene] }} />
          <div>
            <Label>Cabin light</Label>
            <div className="text-base font-semibold">{SCENE_LABEL[scene.scene]}</div>
            <div className="text-xs text-white/45 tabular-nums">
              {nextScene
                ? `${SCENE_LABEL[nextScene.scene]} at ${formatUtcClock(plan.timelineStartUnix + nextScene.startSec)} UTC`
                : "until the end of the flight"}
            </div>
          </div>
        </div>
      </div>

      <div className="mt-4 rounded-xl bg-white/[0.04] px-4 py-3 text-sm text-white/75 ring-1 ring-white/[0.06]">
        {nextSun ? (
          <span className="flex items-center gap-2">
            {nextSun.type === "sunrise" ? (
              <Sunrise className="size-4 shrink-0 text-amber-300" aria-hidden="true" />
            ) : (
              <Sunset className="size-4 shrink-0 text-orange-300" aria-hidden="true" />
            )}
            {nextSun.type === "sunrise" ? "Sunrise" : "Sunset"} at the aircraft {fromNow(nextSun.elapsedSec - elapsedSec)} ·{" "}
            {formatUtcClock(nextSun.unix)} UTC
          </span>
        ) : (
          <span className="text-white/55">No sunrise or sunset before arrival.</span>
        )}
      </div>
      {advice && <p className="mt-3 text-sm leading-relaxed text-white/60">{advice}</p>}
    </Card>
  );
}

// ── Time zones ───────────────────────────────────────────────────────────────

function TimeZonesCard({ plan, nowUnix }: { plan: FlightPlan; nowUnix: number }) {
  const zones = [
    { key: "UTC", city: "Coordinated Universal Time", timeZone: "UTC" },
    { key: plan.origin.iata, city: plan.origin.city, timeZone: plan.origin.timezone },
    { key: plan.destination.iata, city: plan.destination.city, timeZone: plan.destination.timezone },
  ];
  const diffMin =
    timeZoneOffsetMinutes(nowUnix, plan.destination.timezone) - timeZoneOffsetMinutes(nowUnix, plan.origin.timezone);
  const diffText =
    diffMin === 0
      ? `${plan.destination.city} keeps the same time as ${plan.origin.city}.`
      : `${plan.destination.city} is ${formatDuration(Math.abs(diffMin) * 60)} ${diffMin > 0 ? "ahead of" : "behind"} ${plan.origin.city}.`;
  return (
    <Card title="Time zones">
      <ul className="divide-y divide-white/[0.06]">
        {zones.map((zone) => (
          <li key={zone.key} className="flex items-center justify-between gap-3 py-2">
            <div className="min-w-0">
              <div className="text-sm font-semibold">{zone.key}</div>
              <div className="truncate text-xs text-white/40">
                {zone.city} · {formatUtcOffset(timeZoneOffsetMinutes(nowUnix, zone.timeZone))}
              </div>
            </div>
            <div className="text-right tabular-nums">
              <div className="text-lg font-semibold">{formatClock(nowUnix, zone.timeZone)}</div>
              <div className="text-xs text-white/40">{formatDate(nowUnix, zone.timeZone, "en-GB")}</div>
            </div>
          </li>
        ))}
      </ul>
      <p className="mt-3 text-sm text-white/55">{diffText}</p>
    </Card>
  );
}

// ── No flight ────────────────────────────────────────────────────────────────

function NoFlight() {
  return (
    <div className="grid grid-cols-1 gap-5 lg:min-h-[calc(100vh-11rem)] lg:grid-cols-12">
      <Card className="flex flex-col justify-center lg:col-span-5">
        <Label>No flight in progress</Label>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight">The crew panel is standing by.</h1>
        <p className="mt-3 max-w-md text-sm leading-relaxed text-white/55">
          Start a flight on the control page. This panel follows it automatically: flight phase, seat-belt sign, the
          service plan, crew rest, cabin lighting and every routine check and announcement.
        </p>
        <Link
          href="/control"
          className="mt-6 inline-flex w-fit items-center gap-2 rounded-full bg-white px-5 py-2.5 text-sm font-semibold text-black transition hover:bg-white/85"
        >
          Open flight control <ArrowRight className="size-4" aria-hidden="true" />
        </Link>
      </Card>
      <GlobeCard className="min-h-[420px] lg:col-span-7" />
    </div>
  );
}

// ── Panel ────────────────────────────────────────────────────────────────────

/** The cabin crew's view of the flight. A read-only consumer of the flight store. */
export function CrewPanel() {
  const state = useFlightSnapshot(500);
  const wall = useWallClock(1000);
  const geo = useGeoData();
  const plan = state.plan;

  // On narrow screens the timeline scrolls: bring "now" into view once per flight.
  const timelineScroll = useRef<HTMLDivElement>(null);
  const planKey = plan ? `${plan.flightNumber}|${plan.timelineStartUnix}` : null;
  useEffect(() => {
    const el = timelineScroll.current;
    const current = useFlightStore.getState();
    if (!el || !planKey || current.totalSec <= 0 || el.scrollWidth <= el.clientWidth) return;
    el.scrollLeft = (current.elapsedSec / current.totalSec) * el.scrollWidth - el.clientWidth / 2;
  }, [planKey]);

  // Country or sea below the aircraft, looked up when it has moved a few km.
  const lat = state.currentPosition ? Math.round(state.currentPosition.lat * 10) / 10 : null;
  const lng = state.currentPosition ? Math.round(state.currentPosition.lng * 10) / 10 : null;
  const over = useMemo(() => {
    if (!geo || lat === null || lng === null) return null;
    const area = areaNear(geo.areas, { lat, lng });
    return area ? areaName(area, "en") : null;
  }, [geo, lat, lng]);

  const derived = useMemo(() => {
    if (!plan) return null;
    const schedule = buildCabinSchedule(plan);
    const sunEvents = sunEventsForFlight(plan);
    return {
      schedule,
      sunEvents,
      scenes: lightingScenes(plan, schedule),
      sun: sunAlongFlight(plan, 121),
      agenda: buildAgenda(plan, schedule, sunEvents),
    };
  }, [plan]);

  return (
    <div className="min-h-screen bg-[radial-gradient(ellipse_80%_50%_at_50%_-10%,rgb(30_50_90/0.35),transparent_70%)]">
      <Header state={state} wall={wall} />
      <main className="mx-auto max-w-[1680px] px-[clamp(1rem,2.5vw,2.5rem)] pb-8">
        {plan && derived ? (
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            <div className="lg:col-span-7">
              <NowCard state={state} plan={plan} schedule={derived.schedule} agenda={derived.agenda} />
            </div>
            <GlobeCard className="lg:col-span-5" over={plan ? over : null} />

            <Card
              title="Flight timeline"
              aside={<span className="text-xs text-white/35">Simulated from the flight plan · hover a bar for times</span>}
              className="lg:col-span-12"
            >
              <div ref={timelineScroll} className="overflow-x-auto pb-1">
                <div className="min-w-[760px] pr-4">
                  <CrewTimeline
                    plan={plan}
                    schedule={derived.schedule}
                    scenes={derived.scenes}
                    sun={derived.sun}
                    sunEvents={derived.sunEvents}
                    elapsedSec={state.elapsedSec}
                  />
                </div>
              </div>
            </Card>

            <div className="lg:col-span-7">
              <UpcomingCard plan={plan} agenda={derived.agenda} elapsedSec={state.elapsedSec} />
            </div>
            <div className="flex flex-col gap-5 lg:col-span-5">
              <OutsideCard plan={plan} scenes={derived.scenes} sunEvents={derived.sunEvents} elapsedSec={state.elapsedSec} />
              <TimeZonesCard plan={plan} nowUnix={state.simTimeUnix ?? plan.timelineStartUnix} />
            </div>
          </div>
        ) : (
          <NoFlight />
        )}
      </main>
      <footer className="mx-auto flex max-w-[1680px] flex-wrap items-center justify-between gap-3 px-[clamp(1rem,2.5vw,2.5rem)] pb-6 text-[11px] text-white/35">
        <Disclaimer />
        <span>Service, crew rest and lighting are simulated from the flight plan · {MAP_CREDITS}</span>
      </footer>
    </div>
  );
}
