import { create } from "zustand";
import type { FlightState } from "@/lib/flight/types";
import type { FlightPlan } from "@/lib/flight/plan";
import { IDLE_FLIGHT_STATE } from "@/lib/flight/simulate";

export interface FlightStoreState extends FlightState {
  /** The immutable plan of the current flight (route, profile, phases), or null when idle. */
  plan: FlightPlan | null;
}

interface FlightStore extends FlightStoreState {
  /**
   * Merges a partial update into the store. Called by the simulation engine on
   * every tick — the engine is the ONLY writer. Views are read-only consumers
   * and should subscribe with narrow selectors (see `useFlightStore` usage).
   */
  setFlightState: (state: Partial<FlightStoreState>) => void;

  /** Resets to the idle state (no flight loaded). Engine only. */
  reset: () => void;
}

const initialState: FlightStoreState = { ...IDLE_FLIGHT_STATE, plan: null };

export const useFlightStore = create<FlightStore>()((set) => ({
  ...initialState,
  setFlightState: (state) => set(state),
  reset: () => set(initialState),
}));
