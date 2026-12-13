"use client";

import { useMemo, type ReactNode } from "react";
import { Sunrise, Sunset } from "lucide-react";
import type { FlightPlan } from "@/lib/flight/plan";
import type { CabinMilestone, CabinSchedule, LightingSegment } from "@/lib/flight/cabin-schedule";
import type { SunEvent, SunSample } from "@/lib/flight/sun-events";
import { PHASE_COLOR, PHASE_SHORT } from "@/components/shared/phase-style";
import { skyColor } from "@/components/shared/sky";
import { formatUtcClock } from "@/lib/time";
import { phaseLabel } from "@/lib/i18n";
import { blockLabel, blockShortLabel, MILESTONE_LABEL, SCENE_COLOR, SCENE_LABEL } from "./crew-labels";

interface CrewTimelineProps {
  plan: FlightPlan;
  schedule: CabinSchedule;
  scenes: LightingSegment[];
  sun: SunSample[];
  sunEvents: SunEvent[];
  elapsedSec: number;
}

const MARKER_COLOR: Record<CabinMilestone["kind"], string> = {
  announcement: "bg-sky-300",
  check: "bg-emerald-300",
  sign: "bg-amber-300",
  flight: "bg-white",
};

const MARKER_LEGEND: { kind: CabinMilestone["kind"]; label: string }[] = [
  { kind: "announcement", label: "Announcement" },
  { kind: "check", label: "Cabin check" },
  { kind: "sign", label: "Seat-belt sign" },
  { kind: "flight", label: "Take-off / landing" },
];

/** Hour ticks in UTC, spaced so that roughly 4–10 fit on the timeline. */
function utcTicks(startUnix: number, totalSec: number): { sec: number; label: string }[] {
  const hours = totalSec / 3600;
  const step = (hours <= 2 ? 0.5 : hours <= 6 ? 1 : hours <= 12 ? 2 : 3) * 3600;
  const ticks: { sec: number; label: string }[] = [];
  for (let t = Math.ceil(startUnix / step) * step; t < startUnix + totalSec; t += step) {
    ticks.push({ sec: t - startUnix, label: formatUtcClock(t) });
  }
  return ticks;
}

const LANE = "h-7";
const GAP = "gap-1.5";

function LaneLabel({ children }: { children: ReactNode }) {
  return (
    <div className={`${LANE} flex items-center text-[11px] font-semibold tracking-[0.12em] text-white/45 uppercase`}>
      {children}
    </div>
  );
}

/**
 * The flight at a glance for the cabin crew: phases, seat-belt sign,
 * service, crew rest, cabin lighting, daylight outside and the routine
 * checks and announcements — on one time axis with a "now" cursor.
 */
export function CrewTimeline({ plan, schedule, scenes, sun, sunEvents, elapsedSec }: CrewTimelineProps) {
  const total = plan.profile.totalSec;
  const pos = (sec: number) => `${(Math.min(Math.max(sec, 0), total) / total) * 100}%`;
  const span = (start: number, end: number) => `${(Math.max(0, Math.min(end, total) - Math.max(start, 0)) / total) * 100}%`;

  const ticks = useMemo(() => utcTicks(plan.timelineStartUnix, total), [plan.timelineStartUnix, total]);
  const skyGradient = useMemo(
    () =>
      `linear-gradient(to right, ${sun
        .map((s) => `${skyColor(s.sunDeg)} ${((s.elapsedSec / total) * 100).toFixed(2)}%`)
        .join(", ")})`,
    [sun, total],
  );

  const service = schedule.blocks.filter((b) => b.lane === "service");
  const crew = schedule.blocks.filter((b) => b.lane === "crew");
  const nowUnix = plan.timelineStartUnix + elapsedSec;

  return (
    <div>
      <div className="flex gap-4">
        <div className={`flex w-24 shrink-0 flex-col ${GAP}`}>
          <div className="h-6 text-[11px] font-semibold tracking-[0.12em] text-white/30 uppercase">UTC</div>
          <LaneLabel>Flight</LaneLabel>
          <LaneLabel>Seat belts</LaneLabel>
          <LaneLabel>Service</LaneLabel>
          {crew.length > 0 && <LaneLabel>Crew rest</LaneLabel>}
          <LaneLabel>Cabin light</LaneLabel>
          <LaneLabel>Outside</LaneLabel>
          <LaneLabel>PA & checks</LaneLabel>
        </div>

        <div className={`relative flex min-w-0 flex-1 flex-col ${GAP}`}>
          {/* Time axis */}
          <div className="relative h-6 text-[11px] text-white/40 tabular-nums">
            {ticks.map((tick) => (
              <span key={tick.sec} className="absolute top-0 -translate-x-1/2" style={{ left: pos(tick.sec) }}>
                {tick.label}
              </span>
            ))}
          </div>

          {/* Flight phases */}
          <div className={`relative ${LANE} overflow-hidden rounded-md`}>
            {plan.phases.map((segment) => (
              <div
                key={segment.phase}
                title={`${phaseLabel("en", segment.phase)} · ${formatUtcClock(plan.timelineStartUnix + segment.startSec)}–${formatUtcClock(plan.timelineStartUnix + segment.endSec)} UTC`}
                className={`absolute inset-y-0 flex items-center overflow-hidden border-r border-black/40 px-1.5 text-[11px] font-medium whitespace-nowrap text-white/90 ${PHASE_COLOR[segment.phase]}`}
                style={{ left: pos(segment.startSec), width: span(segment.startSec, segment.endSec) }}
              >
                {PHASE_SHORT[segment.phase]}
              </div>
            ))}
          </div>

          {/* Seat-belt sign */}
          <div className={`relative ${LANE} rounded-md bg-white/[0.03]`}>
            {schedule.seatbelt.map((interval) => (
              <div
                key={interval.startSec}
                title={`Seat-belt sign on · ${formatUtcClock(plan.timelineStartUnix + interval.startSec)}–${formatUtcClock(plan.timelineStartUnix + interval.endSec)} UTC`}
                className="absolute inset-y-1 rounded bg-amber-400/80 shadow-[0_0_12px_rgb(251_191_36/0.35)]"
                style={{ left: pos(interval.startSec), width: span(interval.startSec, interval.endSec) }}
              />
            ))}
          </div>

          {/* Service */}
          <div className={`relative ${LANE} rounded-md bg-white/[0.03]`}>
            {service.map((block) => (
              <div
                key={block.id}
                title={`${blockLabel(block)} · ${formatUtcClock(plan.timelineStartUnix + block.startSec)}–${formatUtcClock(plan.timelineStartUnix + block.endSec)} UTC`}
                className={`absolute inset-y-0.5 flex items-center overflow-hidden rounded-md px-2 text-[11px] font-medium whitespace-nowrap ${
                  block.id === "rest"
                    ? "bg-indigo-400/25 text-indigo-100 ring-1 ring-indigo-300/30 ring-inset"
                    : block.id === "duty-free"
                      ? "bg-fuchsia-400/30 text-fuchsia-50"
                      : "bg-rose-400/45 text-white"
                }`}
                style={{ left: pos(block.startSec), width: span(block.startSec, block.endSec) }}
              >
                {blockShortLabel(block)}
              </div>
            ))}
            {service.length === 0 && (
              <span className="absolute inset-0 flex items-center px-2 text-[11px] text-white/35">
                No service window on this flight
              </span>
            )}
          </div>

          {/* Crew rest */}
          {crew.length > 0 && (
            <div className={`relative ${LANE} rounded-md bg-white/[0.03]`}>
              {crew.map((block) => (
                <div
                  key={block.id}
                  title={`${blockLabel(block)} · ${formatUtcClock(plan.timelineStartUnix + block.startSec)}–${formatUtcClock(plan.timelineStartUnix + block.endSec)} UTC`}
                  className="absolute inset-y-0.5 flex items-center overflow-hidden rounded-md border-r-2 border-[#05080f] bg-violet-400/35 px-2 text-[11px] font-medium whitespace-nowrap text-violet-50"
                  style={{ left: pos(block.startSec), width: span(block.startSec, block.endSec) }}
                >
                  {blockShortLabel(block)}
                </div>
              ))}
            </div>
          )}

          {/* Cabin lighting */}
          <div className={`relative ${LANE} overflow-hidden rounded-md`}>
            {scenes.map((segment) => (
              <div
                key={segment.startSec}
                title={`${SCENE_LABEL[segment.scene]} lighting · from ${formatUtcClock(plan.timelineStartUnix + segment.startSec)} UTC`}
                className="absolute inset-y-0 flex items-center overflow-hidden px-1.5 text-[10px] font-semibold whitespace-nowrap text-black/60"
                style={{
                  left: pos(segment.startSec),
                  width: span(segment.startSec, segment.endSec),
                  background: SCENE_COLOR[segment.scene],
                  opacity: segment.scene === "night" || segment.scene === "takeoff" || segment.scene === "landing" ? 0.85 : 0.7,
                }}
              >
                <span className={segment.scene === "night" || segment.scene === "takeoff" || segment.scene === "landing" ? "text-white/80" : ""}>
                  {SCENE_LABEL[segment.scene]}
                </span>
              </div>
            ))}
          </div>

          {/* Daylight outside */}
          <div className={`relative ${LANE} rounded-md`} style={{ background: skyGradient }}>
            {sunEvents.map((event) => {
              const Icon = event.type === "sunrise" ? Sunrise : Sunset;
              return (
                <span
                  key={event.elapsedSec}
                  title={`${event.type === "sunrise" ? "Sunrise" : "Sunset"} at the aircraft · ${formatUtcClock(event.unix)} UTC`}
                  className="absolute top-1/2 flex -translate-x-1/2 -translate-y-1/2 items-center gap-1 rounded-full bg-black/55 px-1.5 py-0.5 text-[10px] font-semibold text-amber-200 tabular-nums"
                  style={{ left: pos(event.elapsedSec) }}
                >
                  <Icon className="size-3" aria-hidden="true" />
                  {formatUtcClock(event.unix)}
                </span>
              );
            })}
          </div>

          {/* Checks and announcements */}
          <div className={`relative ${LANE} rounded-md bg-white/[0.03]`}>
            {schedule.milestones.map((m) => (
              <span
                key={m.id}
                title={`${MILESTONE_LABEL[m.id]} · ${formatUtcClock(plan.timelineStartUnix + m.atSec)} UTC`}
                className={`absolute top-1/2 size-2.5 -translate-x-1/2 -translate-y-1/2 rotate-45 rounded-[2px] ring-2 ring-[#05080f] ${MARKER_COLOR[m.kind]}`}
                style={{ left: pos(m.atSec) }}
              />
            ))}
          </div>

          {/* The past, dimmed, and the "now" cursor */}
          <div
            className="pointer-events-none absolute top-6 bottom-0 left-0 rounded-l-md bg-[#05080f]/50"
            style={{ width: pos(elapsedSec) }}
          />
          <div className="pointer-events-none absolute top-0 bottom-0 w-0" style={{ left: pos(elapsedSec) }}>
            <span className="absolute top-0 left-1/2 -translate-x-1/2 rounded-full bg-white px-1.5 py-px text-[10px] font-bold text-black tabular-nums shadow">
              {formatUtcClock(nowUnix)}
            </span>
            <span className="absolute top-6 bottom-0 left-1/2 w-0.5 -translate-x-1/2 bg-white shadow-[0_0_10px_rgb(255_255_255/0.7)]" />
          </div>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 pl-28 text-[11px] text-white/45">
        {MARKER_LEGEND.map((item) => (
          <span key={item.kind} className="flex items-center gap-1.5">
            <span className={`size-2 rotate-45 rounded-[1px] ${MARKER_COLOR[item.kind]}`} />
            {item.label}
          </span>
        ))}
        <span className="flex items-center gap-1.5">
          <span className="h-2 w-4 rounded-sm bg-amber-400/80" />
          Seat-belt sign on
        </span>
      </div>
    </div>
  );
}
