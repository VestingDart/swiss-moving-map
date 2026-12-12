"use client";

import { FlightGlobe } from "@/components/map/flight-globe";

export function CabinDisplay() {
  return (
    <main className="space-backdrop fixed inset-0 overflow-hidden">
      <FlightGlobe lang="de" camera="auto" className="absolute inset-0" />
    </main>
  );
}
