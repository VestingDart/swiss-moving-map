"use client";

import { useId, useMemo } from "react";
import type { FlightPlan } from "@/lib/flight/plan";
import type { NavFix, ProfilePoint } from "@/lib/flight/nav-log";
import type { SunSample } from "@/lib/flight/sun-events";
import { sampleProfile } from "@/lib/flight/performance";
import { useElementSize } from "@/lib/hooks/use-element-size";
import { formatUtcClock } from "@/lib/time";
import { kmToNm } from "@/lib/units";
import { skyColor } from "@/components/shared/sky";

interface VerticalProfileProps {
  plan: FlightPlan;
  profile: ProfilePoint[];
  fixes: NavFix[];
  sun: SunSample[];
  distanceFlownKm: number;
  altitudeFt: number;
  /** Current climb or descent rate and ground speed: tilt the aircraft symbol along its path. */
  verticalSpeedFpm: number;
  groundSpeedKts: number;
}

const MARGIN = { top: 26, right: 20, bottom: 40, left: 60 };
const MAGENTA = "#ff5fd2";
const YELLOW = "#ffd23f";
const CYAN = "#3fd6ff";

/** A "nice" axis step: 1, 2, 2.5 or 5 × 10ⁿ, giving roughly `target` ticks. */
function niceStep(range: number, target: number): number {
  const raw = range / Math.max(1, target);
  const mag = 10 ** Math.floor(Math.log10(raw));
  for (const f of [1, 2, 2.5, 5, 10]) if (f * mag >= raw) return f * mag;
  return 10 * mag;
}

const altitudeLabel = (ft: number) => (ft >= 10_000 ? `FL${Math.round(ft / 100)}` : `${Math.round(ft)}`);

/**
 * Vertical profile of the whole flight, altitude over distance — in the
 * spirit of a vertical situation display: the planned path in magenta, the
 * flown part in white, top of climb and top of descent, the route
 * checkpoints, the aircraft, and the daylight outside along the route.
 */
export function VerticalProfile({
  plan,
  profile,
  fixes,
  sun,
  distanceFlownKm,
  altitudeFt,
  verticalSpeedFpm,
  groundSpeedKts,
}: VerticalProfileProps) {
  const [ref, { width, height }] = useElementSize<HTMLDivElement>();
  const id = useId().replace(/:/g, "");
  const totalKm = plan.distanceKm;
  const totalNm = kmToNm(totalKm);
  const maxAlt = Math.ceil((plan.profile.cruiseAltitudeFt + 3000) / 5000) * 5000;

  const plotW = Math.max(0, width - MARGIN.left - MARGIN.right);
  const plotH = Math.max(0, height - MARGIN.top - MARGIN.bottom);
  const x = (km: number) => MARGIN.left + (Math.min(Math.max(km, 0), totalKm) / totalKm) * plotW;
  const y = (ft: number) => MARGIN.top + plotH - (Math.max(0, ft) / maxAlt) * plotH;

  const path = useMemo(
    () =>
      profile
        .map((p, i) => `${i === 0 ? "M" : "L"}${(MARGIN.left + (p.distanceKm / totalKm) * plotW).toFixed(1)},${(MARGIN.top + plotH - (p.altitudeFt / maxAlt) * plotH).toFixed(1)}`)
        .join(""),
    [profile, totalKm, plotW, plotH, maxAlt],
  );

  // Daylight along the route, by distance.
  const sunStops = useMemo(
    () =>
      sun.map((s) => ({
        offset: Math.min(1, sampleProfile(plan.profile, s.elapsedSec).distanceKm / totalKm),
        color: skyColor(s.sunDeg),
      })),
    [sun, plan.profile, totalKm],
  );

  const altStep = maxAlt > 20_000 ? 10_000 : 5_000;
  const altTicks: number[] = [];
  for (let ft = altStep; ft < maxAlt; ft += altStep) altTicks.push(ft);

  const nmStep = niceStep(totalNm, Math.max(3, Math.floor(plotW / 110)));
  const nmTicks: number[] = [];
  for (let nm = nmStep; nm < totalNm - nmStep * 0.35; nm += nmStep) nmTicks.push(nm);

  const xNow = x(distanceFlownKm);
  const yNow = y(altitudeFt);
  // Flight-path angle on screen: both axes in px per second of flight.
  const dxPerSec = ((groundSpeedKts * 1.852) / 3600) * (plotW / totalKm);
  const dyPerSec = (verticalSpeedFpm / 60) * (plotH / maxAlt);
  const pathAngleDeg = groundSpeedKts > 30 ? (Math.atan2(-dyPerSec, dxPerSec) * 180) / Math.PI : 0;
  const toc = fixes.find((f) => f.kind === "toc");
  const tod = fixes.find((f) => f.kind === "tod");
  const checkpoints = fixes.filter((f) => f.kind === "checkpoint");
  const ready = width > 0 && height > 0;

  return (
    <div ref={ref} className="relative h-full w-full">
      {ready && (
        <svg width={width} height={height} className="absolute inset-0 font-cockpit" role="img" aria-label="Vertical profile of the flight">
          <defs>
            <clipPath id={`${id}-flown`}>
              <rect x={0} y={0} width={xNow} height={height} />
            </clipPath>
            <clipPath id={`${id}-ahead`}>
              <rect x={xNow} y={0} width={Math.max(0, width - xNow)} height={height} />
            </clipPath>
            <linearGradient id={`${id}-fill`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor={MAGENTA} stopOpacity={0.16} />
              <stop offset="1" stopColor={MAGENTA} stopOpacity={0} />
            </linearGradient>
            <linearGradient id={`${id}-sun`} x1="0" y1="0" x2="1" y2="0">
              {sunStops.map((s, i) => (
                <stop key={i} offset={s.offset} stopColor={s.color} />
              ))}
            </linearGradient>
          </defs>

          {/* Grid and altitude scale, with the cruise level marked on the scale */}
          {altTicks.map((ft) => (
            <g key={ft}>
              <line x1={MARGIN.left} x2={MARGIN.left + plotW} y1={y(ft)} y2={y(ft)} stroke="#ffffff" strokeOpacity={0.07} />
              {Math.abs(y(ft) - y(plan.profile.cruiseAltitudeFt)) > 13 && (
                <text x={MARGIN.left - 10} y={y(ft) + 4} textAnchor="end" fontSize={11} fill="#ffffff" fillOpacity={0.5}>
                  {altitudeLabel(ft)}
                </text>
              )}
            </g>
          ))}
          <line
            x1={MARGIN.left}
            x2={MARGIN.left + plotW}
            y1={y(plan.profile.cruiseAltitudeFt)}
            y2={y(plan.profile.cruiseAltitudeFt)}
            stroke={CYAN}
            strokeOpacity={0.35}
            strokeDasharray="2 5"
          />
          <text
            x={MARGIN.left - 10}
            y={y(plan.profile.cruiseAltitudeFt) + 4}
            textAnchor="end"
            fontSize={11}
            fontWeight={700}
            fill={CYAN}
          >
            {altitudeLabel(plan.profile.cruiseAltitudeFt)}
          </text>

          {/* Distance axis */}
          <line x1={MARGIN.left} x2={MARGIN.left + plotW} y1={y(0)} y2={y(0)} stroke="#ffffff" strokeOpacity={0.4} />
          {nmTicks.map((nm) => {
            const tx = x(nm * 1.852);
            return (
              <g key={nm}>
                <line x1={tx} x2={tx} y1={y(0)} y2={y(0) + 4} stroke="#ffffff" strokeOpacity={0.4} />
                <text x={tx} y={y(0) + 26} textAnchor="middle" fontSize={10} fill="#ffffff" fillOpacity={0.45}>
                  {Math.round(nm)}
                </text>
              </g>
            );
          })}
          <text x={MARGIN.left + plotW} y={y(0) + 26} textAnchor="end" fontSize={10} fill="#ffffff" fillOpacity={0.35}>
            NM
          </text>

          {/* Daylight outside along the route */}
          <rect x={MARGIN.left} y={y(0) + 7} width={plotW} height={6} rx={2} fill={`url(#${id}-sun)`} opacity={0.9} />

          {/* Checkpoints */}
          {checkpoints.map((fix) => (
            <line
              key={fix.name}
              x1={x(fix.distanceKm)}
              x2={x(fix.distanceKm)}
              y1={y(fix.altitudeFt) + 4}
              y2={y(0)}
              stroke="#ffffff"
              strokeOpacity={fix.distanceKm <= distanceFlownKm ? 0.06 : 0.14}
              strokeDasharray="1 3"
            />
          ))}

          {/* Planned profile ahead, flown profile behind */}
          <g clipPath={`url(#${id}-ahead)`}>
            <path d={`${path}L${x(totalKm)},${y(0)}L${x(0)},${y(0)}Z`} fill={`url(#${id}-fill)`} />
            <path d={path} fill="none" stroke={MAGENTA} strokeWidth={2.2} strokeLinejoin="round" />
          </g>
          <g clipPath={`url(#${id}-flown)`}>
            <path d={path} fill="none" stroke="#e8edf5" strokeOpacity={0.75} strokeWidth={2} strokeLinejoin="round" />
          </g>

          {/* Top of climb, top of descent */}
          {[toc, tod].map((fix) =>
            fix ? (
              <g key={fix.kind}>
                <circle cx={x(fix.distanceKm)} cy={y(fix.altitudeFt)} r={4} fill="#000" stroke={MAGENTA} strokeWidth={1.6} />
                <text
                  x={x(fix.distanceKm)}
                  y={y(fix.altitudeFt) - 10}
                  textAnchor={fix.kind === "toc" ? "start" : "end"}
                  fontSize={11}
                  fontWeight={700}
                  fill={MAGENTA}
                >
                  {fix.name} {formatUtcClock(plan.timelineStartUnix + fix.elapsedSec)}Z
                </text>
              </g>
            ) : null,
          )}

          {/* Airports */}
          <text x={x(0)} y={y(0) + 26} textAnchor="start" fontSize={11} fontWeight={700} fill="#ffffff">
            {plan.origin.icao}
          </text>
          <text x={x(totalKm)} y={y(0) + 38} textAnchor="end" fontSize={11} fontWeight={700} fill="#ffffff">
            {plan.destination.icao}
          </text>

          {/* Aircraft */}
          <line x1={xNow} x2={xNow} y1={yNow + 6} y2={y(0)} stroke={YELLOW} strokeOpacity={0.45} strokeDasharray="3 3" />
          <path
            d="M9,0 L-6,-6 L-3,0 L-6,6 Z"
            transform={`translate(${xNow} ${yNow}) rotate(${pathAngleDeg.toFixed(1)})`}
            fill={YELLOW}
            stroke="#000"
            strokeWidth={1}
          />
        </svg>
      )}
    </div>
  );
}
