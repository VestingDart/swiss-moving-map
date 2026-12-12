import { BRAND } from "@/lib/brand";

/** The mandatory non-affiliation notice, for every user-facing page. */
export function Disclaimer({ className }: { className?: string }) {
  return <p className={className}>{BRAND.disclaimer}</p>;
}

/** Data credits for the map (see docs/data-sources.md). */
export const MAP_CREDITS = "Imagery NASA · Map data Natural Earth · Airports OurAirports · MapLibre";
