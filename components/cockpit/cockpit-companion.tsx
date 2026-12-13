"use client";

import Link from "next/link";
import { useMemo, useState, type ReactNode } from "react";
import type { FlightPlan } from "@/lib/flight/plan";
import type { FlightPhase } from "@/lib/flight/types";
import type { FlightStoreState } from "@/lib/stores/flight-store";
import type { CameraSetting } from "@/lib/map/camera";
import { FlightGlobe } from "@/components/map/flight-globe";
import { Disclaimer, MAP_CREDITS } from "@/components/shared/disclaimer";
import { BRAND } from "@/lib/brand";
import { iasFromTas, totalAirTemperatureC } from "@/lib/flight/atmosphere";
import { navLog, verticalProfile, type NavFix } from "@/lib/flight/nav-log";
import { nightFlightSec, sunAlongFlight, sunEventsForFlight, type SunEvent } from "@/lib/flight/sun-events";
import { useFlightSnapshot } from "@/lib/hooks/use-flight-snapshot";
import { useWallClock } from "@/lib/hooks/use-rotation";
import { formatDurationClock, formatUtcClock } from "@/lib/time";
import { flightLevel, kmToNm } from "@/lib/units";
import { activeFixIndex, NavLogTable } from "./nav-log-table";
import { VerticalProfile } from "./vertical-profile";

// Avionics colour conventions: green = actual values, cyan = labels of
// selected/reference values, magenta = the active route, amber = attention.

const PHASE_CODE: Record<FlightPhase, string> = {
  AT_GATE: "PREFLIGHT",
  TAXI_OUT: "TAXI",
  TAKEOFF: "TAKEOFF",
  CLIMB: "CLIMB",
  CRUISE: "CRUISE",
  DESCENT: "DESCENT",
  APPROACH: "APPROACH",
  LANDING: "LANDING",
  TAXI_IN: "TAXI IN",
};

function Panel({ title, aside, className = "", children }: { title?: string; aside?: ReactNode; className?: string; children: ReactNode }) {
  return (
    <section className={`flex min-h-0 flex-col rounded-lg border border-white/[0.09] bg-[#05070a] ${className}`}>
      {(title || aside) && (
        <div className="flex items-center justify-between gap-3 border-b border-white/[0.07] px-3 py-2">
          {title && <h2 className="text-[11px] tracking-[0.22em] text-white/55">{title}</h2>}
          {aside}
        </div>
      )}
      <div className="min-h-0 flex-1">{children}</div>
    </section>
  );
}

function Readout({ label, value, unit, tone = "green" }: { label: string; value: string; unit?: string; tone?: "green" | "white" | "amber" }) {
  const color = tone === "amber" ? "text-avionics-amber" : tone === "white" ? "text-white" : "text-avionics-green";
  return (
    <div className="rounded-md border border-white/[0.07] bg-black/60 px-3 py-2">
      <div className="text-[10px] tracking-[0.2em] text-white/50">{label}</div>
      <div className={`mt-0.5 text-[clamp(1.25rem,1.9vw,1.75rem)] leading-tight font-bold tabular-nums ${color}`}>
        {value}
        {unit && <span className="ml-1.5 text-[11px] font-normal tracking-wide text-avionics-cyan">{unit}</span>}
      </div>
    </div>
  );
}

const signed = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${Math.abs(n)}` : "0");
const zulu = (unix: number, seconds = false) => `${formatUtcClock(unix, seconds)}Z`;

// ── Top bar ─────────────────────────────────────────────────────────────────

function TopBar({ state, wall }: { state: FlightStoreState; wall: number | null }) {
  const plan = state.plan;
  const now = state.simTimeUnix ?? wall;
  return (
    <header className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border-b border-white/[0.08] px-4 py-2.5">
      <div className="flex items-center gap-4">
        <div className="hidden leading-tight sm:block">
          <div className="text-[10px] tracking-[0.24em] text-white/45">EFB COMPANION</div>
          <div className="text-sm font-bold">{BRAND.productName.toUpperCase()}</div>
        </div>
        {plan && (
          <div className="flex items-center gap-3 text-base font-bold whitespace-nowrap sm:border-l sm:border-white/10 sm:pl-4">
            <span>{plan.flightNumber}</span>
            <span className="text-avionics-cyan">
              {plan.origin.icao} <span className="text-white/40">→</span> {plan.destination.icao}
            </span>
            <span className="rounded border border-white/15 px-1.5 text-xs text-white/75" title={plan.aircraft.type}>
              {plan.aircraft.icaoType}
            </span>
          </div>
        )}
      </div>

      {plan && (
        <div className="flex items-center gap-3">
          <span className="rounded border border-avionics-green/60 px-3 py-1 text-sm font-bold tracking-[0.16em] text-avionics-green">
            {state.status === "arrived" ? "ARRIVED" : PHASE_CODE[state.phase]}
          </span>
          {state.status === "paused" && (
            <span className="animate-pulse rounded bg-avionics-amber px-2 py-1 text-xs font-bold text-black">SIM PAUSED</span>
          )}
          {state.simSpeed !== 1 && state.status !== "paused" && (
            <span className="rounded border border-avionics-amber/70 px-2 py-1 text-xs font-bold text-avionics-amber">
              SIM ×{state.simSpeed}
            </span>
          )}
        </div>
      )}

      {now !== null && (
        <div className="text-right leading-tight">
          <div className="text-[10px] tracking-[0.24em] text-white/45">UTC</div>
          <div className="text-2xl font-bold text-white tabular-nums">{zulu(now, true)}</div>
        </div>
      )}
    </header>
  );
}

// ── Map ──────────────────────────────────────────────────────────────────────

const MAP_VIEWS: { value: CameraSetting; label: string }[] = [
  { value: "local", label: "N-UP" },
  { value: "follow", label: "TRK-UP 3D" },
  { value: "overview", label: "ROUTE" },
];

function MapPanel({ className = "", toFix, state }: { className?: string; toFix: NavFix | null; state: FlightStoreState | null }) {
  const [camera, setCamera] = useState<CameraSetting>("local");
  const plan = state?.plan ?? null;
  return (
    <section className={`relative min-h-[360px] overflow-hidden rounded-lg border border-white/[0.09] bg-black ${className}`}>
      <FlightGlobe lang="en" camera={camera} variant="cockpit" className="space-backdrop absolute inset-0" />
      <div className="absolute top-2 left-2 flex gap-1 rounded-md border border-white/15 bg-black/70 p-1">
        {MAP_VIEWS.map((view) => (
          <button
            key={view.value}
            type="button"
            onClick={() => setCamera(view.value)}
            aria-pressed={camera === view.value}
            className={`rounded px-2.5 py-1 text-[11px] font-bold tracking-[0.12em] transition ${
              camera === view.value ? "bg-avionics-cyan text-black" : "text-avionics-cyan hover:bg-white/10"
            }`}
          >
            {view.label}
          </button>
        ))}
      </div>
      {plan && state && toFix && (
        <div className="absolute top-2 right-2 rounded-md border border-white/15 bg-black/75 px-3 py-2 text-right tabular-nums">
          <div className="text-[10px] tracking-[0.2em] text-white/50">TO</div>
          <div className="text-sm font-bold text-avionics-magenta">{toFix.name}</div>
          <div className="text-sm text-white">
            {Math.round(kmToNm(Math.max(0, toFix.distanceKm - state.distanceFlownKm)))}
            <span className="ml-1 text-[10px] text-avionics-cyan">NM</span>
            <span className="ml-3">{zulu(plan.timelineStartUnix + toFix.elapsedSec)}</span>
          </div>
        </div>
      )}
      {plan && state && (
        <div className="absolute bottom-2 left-2 flex gap-4 rounded-md border border-white/15 bg-black/75 px-3 py-1.5 text-xs tabular-nums">
          <span>
            <span className="text-white/50">GS </span>
            <span className="font-bold text-avionics-green">{Math.round(state.groundSpeedKts)}</span>
          </span>
          <span>
            <span className="text-white/50">TRK </span>
            <span className="font-bold text-avionics-green">{String(Math.round(state.headingDeg) % 360).padStart(3, "0")}°</span>
          </span>
          <span>
            <span className="text-white/50">ALT </span>
            <span className="font-bold text-avionics-green">{flightLevel(state.altitudeFt)}</span>
          </span>
        </div>
      )}
    </section>
  );
}

// ── Flight data ──────────────────────────────────────────────────────────────

function DataPanel({ state, plan, className = "" }: { state: FlightStoreState; plan: FlightPlan; className?: string }) {
  const airborne = !["AT_GATE", "TAXI_OUT", "TAXI_IN"].includes(state.phase) && state.status !== "arrived";
  const ias = airborne ? iasFromTas(state.trueAirspeedKts, state.altitudeFt) : 0;
  const vs = Math.round(state.verticalSpeedFpm / 50) * 50;
  const wind = Math.round(state.windComponentKts);
  const eteSec = Math.max(0, plan.landingUnix - (state.simTimeUnix ?? plan.landingUnix));
  const track = String(Math.round(state.headingDeg) % 360).padStart(3, "0");

  return (
    <Panel
      title="FLIGHT DATA"
      aside={<span className="text-[10px] tracking-[0.18em] text-white/35">ISA MODEL · SIMULATED</span>}
      className={className}
    >
      <div className="grid grid-cols-3 gap-2 p-3">
        <Readout label="GS" value={String(Math.round(state.groundSpeedKts))} unit="KT" />
        <Readout label="TAS" value={airborne ? String(Math.round(state.trueAirspeedKts)) : "—"} unit="KT" />
        <Readout label="IAS" value={airborne ? String(Math.round(ias)) : "—"} unit="KT" />
        <Readout label="MACH" value={airborne ? state.mach.toFixed(3).replace(/^0/, "") : "—"} />
        <Readout label="ALT" value={flightLevel(state.altitudeFt)} />
        <Readout label="V/S" value={signed(vs)} unit="FPM" tone={Math.abs(vs) > 0 ? "green" : "white"} />
        <Readout label="TRK" value={`${track}°`} unit="T" />
        <Readout label="SAT" value={signed(Math.round(state.outsideAirTempC))} unit="°C" />
        <Readout
          label="TAT"
          value={signed(Math.round(totalAirTemperatureC(state.outsideAirTempC, airborne ? state.mach : 0)))}
          unit="°C"
        />
        <Readout label="WIND" value={airborne ? `${wind >= 0 ? "TL" : "HD"} ${Math.abs(wind)}` : "—"} unit="KT" />
        <Readout label="DTG" value={String(Math.round(kmToNm(state.distanceRemainingKm)))} unit="NM" />
        <Readout label="ETE" value={formatDurationClock(eteSec)} unit="H:M" tone="white" />
      </div>
      <div className="flex flex-wrap justify-between gap-2 border-t border-white/[0.07] px-3 py-2 text-xs text-white/60 tabular-nums">
        <span>
          ETA <span className="font-bold text-white">{zulu(plan.landingUnix)}</span>
        </span>
        <span>
          CRZ <span className="font-bold text-avionics-cyan">{flightLevel(plan.profile.cruiseAltitudeFt)}</span> / M
          {plan.aircraft.cruiseMach.toFixed(2).replace(/^0/, "")}
        </span>
        <span>
          GC DIST <span className="font-bold text-white">{Math.round(kmToNm(plan.distanceKm))}</span> NM
        </span>
      </div>
    </Panel>
  );
}

// ── Times ────────────────────────────────────────────────────────────────────

function TimesPanel({
  plan,
  elapsedSec,
  nightSec,
  sunEvents,
  className = "",
}: {
  plan: FlightPlan;
  elapsedSec: number;
  nightSec: number;
  sunEvents: SunEvent[];
  className?: string;
}) {
  const p = plan.profile;
  const rows = [
    { label: "OUT", sec: p.offBlockSec, note: "OFF BLOCK" },
    { label: "OFF", sec: p.takeoffSec, note: "TAKEOFF" },
    { label: "T/C", sec: p.topOfClimbSec, note: "TOP OF CLIMB" },
    { label: "T/D", sec: p.topOfDescentSec, note: "TOP OF DESCENT" },
    { label: "ON", sec: p.landingSec, note: "TOUCHDOWN" },
    { label: "IN", sec: p.onBlockSec, note: "ON BLOCK" },
  ];
  const nextSun = sunEvents.find((e) => e.elapsedSec > elapsedSec) ?? null;
  return (
    <Panel title="TIMES · UTC" className={className}>
      <div className="grid grid-cols-2 gap-x-4 px-3 py-2">
        {rows.map((row) => {
          const actual = elapsedSec >= row.sec;
          return (
            <div key={row.label} className="flex items-baseline justify-between border-b border-white/[0.05] py-1.5 tabular-nums">
              <span className="w-10 text-sm font-bold text-avionics-cyan">{row.label}</span>
              <span className="flex-1 truncate text-[10px] tracking-[0.12em] text-white/35">{row.note}</span>
              <span className="text-base font-bold text-white">{zulu(plan.timelineStartUnix + row.sec)}</span>
              <span className={`ml-2 w-8 text-right text-[10px] font-bold ${actual ? "text-avionics-green" : "text-white/35"}`}>
                {actual ? "ACT" : "EST"}
              </span>
            </div>
          );
        })}
      </div>
      <div className="grid grid-cols-3 gap-2 px-3 pt-1 pb-2">
        <Readout label="BLOCK" value={formatDurationClock(p.onBlockSec - p.offBlockSec)} tone="white" />
        <Readout label="FLIGHT" value={formatDurationClock(p.landingSec - p.takeoffSec)} tone="white" />
        <Readout label="NIGHT" value={formatDurationClock(nightSec)} tone="white" />
      </div>
      <div className="border-t border-white/[0.07] px-3 py-2 text-xs text-white/60 tabular-nums">
        {nextSun ? (
          <>
            NEXT {nextSun.type === "sunrise" ? "SUNRISE" : "SUNSET"} AT A/C{" "}
            <span className="font-bold text-avionics-amber">{zulu(nextSun.unix)}</span>
          </>
        ) : (
          "NO SUNRISE OR SUNSET BEFORE ON BLOCK"
        )}
      </div>
    </Panel>
  );
}

// ── Companion ────────────────────────────────────────────────────────────────

function NoFlight() {
  return (
    <div className="grid grid-cols-1 gap-3 p-3 lg:min-h-[calc(100vh-9rem)] lg:grid-cols-12">
      <section className="flex flex-col justify-center rounded-lg border border-white/[0.09] bg-[#05070a] p-8 lg:col-span-5">
        <div className="text-[11px] tracking-[0.24em] text-avionics-amber">NO ACTIVE FLIGHT PLAN</div>
        <h1 className="mt-3 text-2xl font-bold">Cockpit companion standing by</h1>
        <p className="mt-3 max-w-md font-sans text-sm leading-relaxed text-white/55">
          Start a simulated flight on the control page. This companion then shows flight data, a vertical profile, a
          navigation log and block times — all derived from the simulation, for demonstration only.
        </p>
        <Link
          href="/control"
          className="mt-6 block w-fit rounded-md border border-avionics-cyan px-4 py-2 text-sm font-bold tracking-[0.14em] text-avionics-cyan transition hover:bg-avionics-cyan hover:text-black"
        >
          OPEN FLIGHT CONTROL
        </Link>
      </section>
      <MapPanel className="lg:col-span-7" toFix={null} state={null} />
    </div>
  );
}

/** EFB-style companion view for the flight deck. A read-only consumer of the flight store. */
export function CockpitCompanion() {
  const state = useFlightSnapshot(250);
  const wall = useWallClock(1000);
  const plan = state.plan;

  const derived = useMemo(() => {
    if (!plan) return null;
    return {
      fixes: navLog(plan),
      profile: verticalProfile(plan.profile),
      sun: sunAlongFlight(plan, 121),
      sunEvents: sunEventsForFlight(plan),
      nightSec: nightFlightSec(plan),
    };
  }, [plan]);

  const toIndex = derived ? activeFixIndex(derived.fixes, state.elapsedSec) : -1;
  const toFix = derived && toIndex >= 0 ? derived.fixes[toIndex] : null;

  return (
    <div className="min-h-[calc(100vh-2.5rem)] bg-black font-cockpit text-white">
      <TopBar state={state} wall={wall} />
      {plan && derived ? (
        <main className="grid grid-cols-1 gap-3 p-3 lg:grid-cols-12">
          <MapPanel className="lg:col-span-7 lg:min-h-[400px]" toFix={toFix} state={state} />
          <DataPanel className="lg:col-span-5" state={state} plan={plan} />

          <Panel
            title="VERTICAL PROFILE"
            aside={<span className="text-[10px] tracking-[0.18em] text-white/35">ALT / DIST · OUTSIDE LIGHT BELOW AXIS</span>}
            className="lg:col-span-12"
          >
            <div className="h-[220px] px-1">
              <VerticalProfile
                plan={plan}
                profile={derived.profile}
                fixes={derived.fixes}
                sun={derived.sun}
                distanceFlownKm={state.distanceFlownKm}
                altitudeFt={state.altitudeFt}
                verticalSpeedFpm={state.verticalSpeedFpm}
                groundSpeedKts={state.groundSpeedKts}
              />
            </div>
          </Panel>

          <Panel
            title="NAV LOG · GREAT CIRCLE"
            aside={<span className="text-[10px] tracking-[0.18em] text-white/35">10° CHECKPOINTS · SIMULATED</span>}
            className="h-[280px] lg:col-span-7"
          >
            <NavLogTable
              fixes={derived.fixes}
              timelineStartUnix={plan.timelineStartUnix}
              elapsedSec={state.elapsedSec}
              distanceFlownKm={state.distanceFlownKm}
              takeoffSec={plan.profile.takeoffSec}
            />
          </Panel>
          <TimesPanel
            className="lg:col-span-5"
            plan={plan}
            elapsedSec={state.elapsedSec}
            nightSec={derived.nightSec}
            sunEvents={derived.sunEvents}
          />
        </main>
      ) : (
        <NoFlight />
      )}
      <footer className="flex flex-wrap justify-between gap-2 px-4 pb-4 font-sans text-[11px] text-white/35">
        <Disclaimer />
        <span>{MAP_CREDITS}</span>
      </footer>
    </div>
  );
}
