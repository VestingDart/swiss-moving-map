import type { FlightPhase } from "@/lib/flight/types";

/** Timeline colour per flight phase (Tailwind classes), shared by the control page and the crew panel. */
export const PHASE_COLOR: Record<FlightPhase, string> = {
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

/** Short phase names for narrow timeline segments. */
export const PHASE_SHORT: Record<FlightPhase, string> = {
  AT_GATE: "Boarding",
  TAXI_OUT: "Taxi",
  TAKEOFF: "T/O",
  CLIMB: "Climb",
  CRUISE: "Cruise",
  DESCENT: "Descent",
  APPROACH: "Approach",
  LANDING: "Landing",
  TAXI_IN: "Taxi",
};
