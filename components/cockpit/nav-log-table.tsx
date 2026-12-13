"use client";

import { useEffect, useRef } from "react";
import type { NavFix } from "@/lib/flight/nav-log";
import { formatUtcClock } from "@/lib/time";
import { flightLevel, kmToNm } from "@/lib/units";

interface NavLogTableProps {
  fixes: NavFix[];
  timelineStartUnix: number;
  elapsedSec: number;
  distanceFlownKm: number;
  takeoffSec: number;
}

/** The fix the aircraft is flying to: the first one not yet passed (never the departure airport). */
export function activeFixIndex(fixes: NavFix[], elapsedSec: number): number {
  return fixes.findIndex((f) => f.kind !== "departure" && f.elapsedSec > elapsedSec);
}

/**
 * The route as a navigation log: every fix with level, distance to go and
 * time over it. Passed fixes are dimmed, the active one is marked "TO".
 */
export function NavLogTable({ fixes, timelineStartUnix, elapsedSec, distanceFlownKm, takeoffSec }: NavLogTableProps) {
  const active = activeFixIndex(fixes, elapsedSec);
  const containerRef = useRef<HTMLDivElement>(null);
  const activeRef = useRef<HTMLTableRowElement>(null);

  // Keep the active fix in view, inside the table only (the page does not scroll).
  useEffect(() => {
    const container = containerRef.current;
    const row = activeRef.current;
    if (!container || !row) return;
    const top = row.offsetTop - container.clientHeight / 3;
    container.scrollTo({ top: Math.max(0, top), behavior: "smooth" });
  }, [active]);

  return (
    <div ref={containerRef} className="relative h-full overflow-y-auto">
      <table className="w-full font-cockpit text-[13px] tabular-nums">
        <thead className="sticky top-0 z-10 bg-[#05070a] text-[10px] tracking-[0.18em] text-white/45">
          <tr className="text-left">
            <th className="py-1.5 pl-2 font-normal" />
            <th className="py-1.5 font-normal">FIX</th>
            <th className="py-1.5 text-right font-normal">ALT</th>
            <th className="py-1.5 text-right font-normal">DTG</th>
            <th className="py-1.5 pr-2 text-right font-normal">ETA</th>
          </tr>
        </thead>
        <tbody>
          {fixes.map((fix, i) => {
            const passed = fix.kind === "departure" ? elapsedSec >= takeoffSec : fix.elapsedSec <= elapsedSec;
            const isActive = i === active;
            const dtgNm = kmToNm(Math.max(0, fix.distanceKm - distanceFlownKm));
            const nameColor =
              fix.kind === "toc" || fix.kind === "tod"
                ? "text-avionics-magenta"
                : fix.kind === "checkpoint"
                  ? "text-white"
                  : "text-avionics-cyan";
            return (
              <tr
                key={`${fix.kind}-${fix.name}`}
                ref={isActive ? activeRef : undefined}
                className={`border-t border-white/[0.06] ${passed ? "opacity-35" : ""} ${isActive ? "bg-avionics-magenta/[0.08]" : ""}`}
              >
                <td className="w-9 py-1.5 pl-2">
                  {isActive && (
                    <span className="rounded-sm bg-avionics-magenta px-1 text-[10px] font-bold text-black">TO</span>
                  )}
                </td>
                <td className={`py-1.5 font-bold ${nameColor}`}>{fix.name}</td>
                <td className="py-1.5 text-right text-avionics-green">{flightLevel(fix.altitudeFt)}</td>
                <td className="py-1.5 text-right text-white/85">{passed ? "—" : Math.round(dtgNm)}</td>
                <td className="py-1.5 pr-2 text-right text-white/85">
                  {formatUtcClock(timelineStartUnix + fix.elapsedSec)}
                  <span className="text-white/40">Z</span>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
