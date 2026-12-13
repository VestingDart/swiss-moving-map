import {
  BellRing,
  ClipboardCheck,
  Coffee,
  DoorClosed,
  DoorOpen,
  Megaphone,
  Moon,
  PlaneLanding,
  PlaneTakeoff,
  ShieldCheck,
  ShoppingBag,
  Sunrise,
  UtensilsCrossed,
  type LucideIcon,
} from "lucide-react";
import type { CabinBlock, CabinBlockId, CabinMilestoneId, LightingScene, MealKind } from "@/lib/flight/cabin-schedule";

// English labels for the crew panel. Crew interfaces stay in English, the
// working language of an international crew.

const MEAL: Record<MealKind, string> = {
  breakfast: "Breakfast",
  lunch: "Lunch",
  dinner: "Dinner",
  light: "Light meal",
  snack: "Snack & drinks",
};

const BLOCK: Record<CabinBlockId, string> = {
  service: "Snack & drinks service",
  "main-meal": "Meal service",
  "duty-free": "Duty-free sales",
  "drinks-round": "Drinks round",
  rest: "Rest · lights dimmed",
  "pre-landing": "Pre-landing service",
  "crew-rest-1": "Crew rest · group 1",
  "crew-rest-2": "Crew rest · group 2",
};

/** "Lunch service", "Duty-free sales", "Crew rest · group 1" */
export function blockLabel(block: CabinBlock): string {
  if (block.meal && block.id !== "service") return `${MEAL[block.meal]} service`;
  return BLOCK[block.id];
}

/** Short label for a timeline bar. */
export function blockShortLabel(block: CabinBlock): string {
  if (block.meal && block.id !== "service") return MEAL[block.meal];
  switch (block.id) {
    case "service":
      return "Snack & drinks";
    case "duty-free":
      return "Duty-free";
    case "drinks-round":
      return "Drinks";
    case "rest":
      return "Rest · dimmed";
    case "crew-rest-1":
      return "Group 1";
    case "crew-rest-2":
      return "Group 2";
    default:
      return BLOCK[block.id];
  }
}

export function blockIcon(block: CabinBlock): LucideIcon {
  switch (block.id) {
    case "duty-free":
      return ShoppingBag;
    case "drinks-round":
      return Coffee;
    case "rest":
    case "crew-rest-1":
    case "crew-rest-2":
      return Moon;
    default:
      return UtensilsCrossed;
  }
}

export const MILESTONE_LABEL: Record<CabinMilestoneId, string> = {
  "doors-armed": "Doors armed & cross-checked",
  "safety-demo": "Safety demonstration",
  "cabin-secure-takeoff": "Cabin secure for take-off",
  takeoff: "Take-off",
  "belt-off": "Seat-belt sign off",
  "descent-pa": "Descent announcement",
  "belt-on": "Seat-belt sign on",
  "cabin-secure-landing": "Cabin secure for landing",
  landing: "Landing",
  "arrival-pa": "Arrival announcement",
  "doors-disarmed": "Doors disarmed & cross-checked",
};

export const MILESTONE_ICON: Record<CabinMilestoneId, LucideIcon> = {
  "doors-armed": DoorClosed,
  "safety-demo": Megaphone,
  "cabin-secure-takeoff": ShieldCheck,
  takeoff: PlaneTakeoff,
  "belt-off": BellRing,
  "descent-pa": Megaphone,
  "belt-on": BellRing,
  "cabin-secure-landing": ShieldCheck,
  landing: PlaneLanding,
  "arrival-pa": Megaphone,
  "doors-disarmed": DoorOpen,
};

export const CHECK_ICON = ClipboardCheck;
export const SUNRISE_ICON = Sunrise;

export const SCENE_LABEL: Record<LightingScene, string> = {
  boarding: "Boarding",
  takeoff: "Take-off · dimmed",
  cruise: "Cruise",
  dining: "Dining",
  night: "Night",
  "wake-up": "Wake-up",
  landing: "Landing · dimmed",
  arrival: "Arrival",
};

/** Swatch colours for the lighting scenes (inline styles: data-driven). */
export const SCENE_COLOR: Record<LightingScene, string> = {
  boarding: "#efe4d2",
  takeoff: "#46557a",
  cruise: "#b9c8dd",
  dining: "#f0b35a",
  night: "#2b3a9a",
  "wake-up": "#ee8f6a",
  landing: "#46557a",
  arrival: "#efe4d2",
};
