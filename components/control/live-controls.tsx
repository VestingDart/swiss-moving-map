"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  FastForward,
  Pause,
  Play,
  Rewind,
  SkipBack,
  Square,
  Sunrise,
  Sunset,
  type LucideIcon,
} from "lucide-react";
import type { FlightPhase } from "@/lib/flight/types";
import { useFlightStore, type FlightStoreState } from "@/lib/stores/flight-store";
import { getFlightEngine } from "@/lib/flight/engine";
import { sunEventsForFlight } from "@/lib/flight/sun-events";
import { phaseLabel } from "@/lib/i18n";
import { flightLevel } from "@/lib/units";
import { formatClock, formatDurationClock, formatUtcClock } from "@/lib/time";

const SPEEDS = [1, 10, 30, 60, 120, 300, 600] as const;
const SMALL_STEP_SEC = 5 * 60;
const BIG_STEP_SEC = 30 * 60;

const PHASE_COLOR: Record<FlightPhase, string> = {
  AT_GATE: "bg-slate-500/50",
  TAXI_OUT: "bg-slate-400/50",
  TAKEOFF: "bg-emerald-400/80",
  CLIMB: "bg-emerald-400/55",
  CRUISE: "bg-sky-400/45",
  DESCENT: "bg-amber-400/55",
  APPROACH: "bg-amber-400/75",
  LANDING: "bg-orange-400/85",
  TAXI_IN: "bg-slate-400/50",
};

interface Jump {
  label: string;
  sec: number;
  icon?: LucideIcon;
}

function IconButton({
  label,
  onClick,
  children,
  primary = false,
}: {
  label: string;
  onClick: () => void;
  children: React.ReactNode;
  primary?: boolean;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className={`flex items-center justify-center rounded-full transition ${
        primary
          ? "size-12 bg-white text-ink shadow-lg shadow-black/40 hover:bg-white/90"
          : "size-10 bg-white/[0.07] text-white/80 ring-1 ring-white/10 hover:bg-white/15"
      }`}
    >
      {children}
    </button>
  );
}

/** Timeline scrubber, jump points and transport controls for the running flight. */
export function LiveControls({ state }: { state: FlightStoreState }) {
  const plan = state.plan;
  const engine = getFlightEngine();
  const [drag, setDrag] = useState<number | null>(null);
  const lastSeek = useRef(0);
  const sunEvents = useMemo(() => (plan ? sunEventsForFlight(plan) : []), [plan]);
  const running = state.status === "running";
  const elapsed = state.elapsedSec;

  const jumps = useMemo<Jump[]>(() => {
    if (!plan) return [];
    const p = plan.profile;
    const list: Jump[] = [
      { label: "Boarding", sec: 0 },
      { label: "Pushback", sec: p.offBlockSec - 20 },
      { label: "Takeoff", sec: p.takeoffSec - 40 },
      { label: "Top of climb", sec: p.topOfClimbSec },
      { label: "Mid-cruise", sec: (p.topOfClimbSec + p.topOfDescentSec) / 2 },
      { label: "Top of descent", sec: p.topOfDescentSec },
      { label: "Final approach", sec: p.landingSec - 240 },
      { label: "Touchdown", sec: p.landingSec - 30 },
      { label: "At gate", sec: p.onBlockSec },
    ];
    for (const event of sunEvents) {
      list.push({
        label: `${event.type === "sunrise" ? "Sunrise" : "Sunset"} ${formatUtcClock(event.unix)}Z`,
        sec: Math.max(0, event.elapsedSec - 180),
        icon: event.type === "sunrise" ? Sunrise : Sunset,
      });
    }
    return list.sort((a, b) => a.sec - b.sec);
  }, [plan, sunEvents]);

  // Keyboard: space plays/pauses, arrows step through time (Shift for bigger steps).
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)) return;
      const { elapsedSec: current, status } = useFlightStore.getState();
      if (status === "idle") return;
      if (event.code === "Space") {
        event.preventDefault();
        if (status === "running") engine.pause();
        else engine.resume();
      } else if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
        event.preventDefault();
        const step = (event.shiftKey ? BIG_STEP_SEC : SMALL_STEP_SEC) * (event.key === "ArrowRight" ? 1 : -1);
        engine.seek(Math.max(0, current + step));
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [engine]);

  if (!plan) return null;
  const total = plan.profile.totalSec;
  const shown = drag ?? elapsed;
  const pct = (shown / total) * 100;
  const { origin, destination } = plan;
  const now = state.simTimeUnix ?? plan.timelineStartUnix;
  const onGround = state.phase === "AT_GATE" || state.phase === "TAXI_OUT" || state.phase === "TAXI_IN" || state.status === "arrived";

  const seek = (sec: number, final = false) => {
    setDrag(final ? null : sec);
    const t = performance.now();
    if (final || t - lastSeek.current > 60) {
      lastSeek.current = t;
      engine.seek(sec);
    }
  };

  return (
    <section className="rounded-2xl bg-white/[0.04] p-5 ring-1 ring-white/10">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div>
          <div className="text-[11px] font-semibold tracking-[0.16em] text-white/50 uppercase">Live flight</div>
          <div className="mt-1 flex items-baseline gap-3">
            <span className="text-2xl font-semibold tracking-tight">
              {origin.iata} → {destination.iata}
            </span>
            <span className="font-mono text-sm text-white/55">{plan.flightNumber}</span>
          </div>
        </div>
        <div className="flex items-center gap-2 text-sm">
          <span
            className={`rounded-full px-3 py-1 ring-1 ${
              running
                ? "bg-emerald-400/10 text-emerald-200 ring-emerald-300/30"
                : state.status === "arrived"
                  ? "bg-sky-400/10 text-sky-200 ring-sky-300/30"
                  : "bg-amber-400/10 text-amber-200 ring-amber-300/30"
            }`}
          >
            {running ? `Running · ${state.simSpeed}×` : state.status === "arrived" ? "Arrived" : "Paused"}
          </span>
          <span className="rounded-full bg-white/[0.07] px-3 py-1 text-white/80 ring-1 ring-white/10">
            {phaseLabel("en", state.phase)}
          </span>
        </div>
      </div>

      <dl className="mt-5 grid grid-cols-2 gap-4 sm:grid-cols-5">
        {(
          [
            ["Sim time", `${formatUtcClock(now, true)}Z`],
            [origin.iata, formatClock(now, origin.timezone)],
            [destination.iata, formatClock(now, destination.timezone)],
            ["Altitude", onGround ? "On ground" : flightLevel(state.altitudeFt)],
            ["Ground speed", `${Math.round(state.groundSpeedKts)} kt`],
          ] as const
        ).map(([label, value]) => (
          <div key={label}>
            <dt className="text-[10px] font-semibold tracking-[0.16em] text-white/45 uppercase">{label}</dt>
            <dd className="mt-1 text-lg font-semibold tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>

      {/* Scrubber: phases as coloured segments, sun events as small marks. */}
      <div className="mt-6">
        <div className="relative h-9">
          <div className="absolute inset-x-0 top-3 flex h-3 overflow-hidden rounded-full">
            {plan.phases.map((segment) => (
              <div
                key={segment.phase}
                title={phaseLabel("en", segment.phase)}
                className={PHASE_COLOR[segment.phase]}
                style={{ width: `${segment.endPct - segment.startPct}%` }}
              />
            ))}
          </div>
          <div className="pointer-events-none absolute top-3 left-0 h-3 rounded-full bg-white/25" style={{ width: `${pct}%` }} />
          {sunEvents.map((event) => (
            <span
              key={event.elapsedSec}
              className={`pointer-events-none absolute top-0 size-2 -translate-x-1/2 rounded-full ${
                event.type === "sunrise" ? "bg-amber-300" : "bg-orange-400"
              }`}
              style={{ left: `${(event.elapsedSec / total) * 100}%` }}
            />
          ))}
          <div
            className="pointer-events-none absolute top-1.5 h-6 w-1.5 -translate-x-1/2 rounded-full bg-white shadow-[0_0_0_3px_rgba(229,32,46,0.6)]"
            style={{ left: `${pct}%` }}
          />
          <input
            type="range"
            aria-label="Flight timeline"
            min={0}
            max={Math.round(total)}
            step={1}
            value={Math.round(shown)}
            onChange={(event) => seek(Number(event.target.value))}
            onPointerUp={(event) => seek(Number((event.target as HTMLInputElement).value), true)}
            onKeyUp={(event) => seek(Number((event.target as HTMLInputElement).value), true)}
            className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
          />
        </div>
        <div className="mt-1 flex justify-between text-xs text-white/45 tabular-nums">
          <span>{formatDurationClock(shown)} elapsed</span>
          <span>{formatDurationClock(total - shown)} to gate</span>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap gap-1.5">
        {jumps.map((jump) => {
          const Icon = jump.icon;
          const passed = elapsed >= jump.sec + 1;
          return (
            <button
              key={`${jump.label}-${jump.sec}`}
              type="button"
              onClick={() => engine.seek(jump.sec)}
              className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs ring-1 transition hover:bg-white/15 ${
                passed ? "bg-white/[0.03] text-white/45 ring-white/5" : "bg-white/[0.07] text-white/85 ring-white/10"
              }`}
            >
              {Icon && <Icon className="size-3.5 text-amber-300" />}
              {jump.label}
            </button>
          );
        })}
      </div>

      <div className="mt-6 flex flex-wrap items-center gap-3 border-t border-white/10 pt-5">
        <IconButton label="Back to boarding" onClick={() => engine.seek(0)}>
          <SkipBack className="size-4" />
        </IconButton>
        <IconButton label="Back 30 minutes" onClick={() => engine.seek(Math.max(0, elapsed - BIG_STEP_SEC))}>
          <Rewind className="size-4" />
        </IconButton>
        <IconButton label={running ? "Pause" : "Play"} onClick={() => (running ? engine.pause() : engine.resume())} primary>
          {running ? <Pause className="size-5" /> : <Play className="ml-0.5 size-5" />}
        </IconButton>
        <IconButton label="Forward 30 minutes" onClick={() => engine.seek(elapsed + BIG_STEP_SEC)}>
          <FastForward className="size-4" />
        </IconButton>

        <div className="ml-2 flex flex-wrap items-center gap-1 rounded-full bg-white/[0.05] p-1 ring-1 ring-white/10" role="group" aria-label="Simulation speed">
          {SPEEDS.map((speed) => (
            <button
              key={speed}
              type="button"
              aria-pressed={state.simSpeed === speed}
              onClick={() => engine.setSpeed(speed)}
              className={`rounded-full px-2.5 py-1 text-xs font-semibold tabular-nums transition ${
                state.simSpeed === speed ? "bg-white text-ink" : "text-white/70 hover:bg-white/10"
              }`}
            >
              {speed}×
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => engine.reset()}
          className="ml-auto flex items-center gap-2 rounded-full px-4 py-2 text-sm text-white/70 ring-1 ring-white/15 transition hover:bg-accent/15 hover:text-white hover:ring-accent/50"
        >
          <Square className="size-3.5" />
          End flight
        </button>
      </div>
      <p className="mt-3 text-xs text-white/35">Keyboard: Space play/pause · ←/→ 5 min · Shift+←/→ 30 min</p>
    </section>
  );
}
