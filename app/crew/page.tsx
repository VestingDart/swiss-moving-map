import type { Metadata } from "next";
import { CrewPanel } from "@/components/crew/crew-panel";

export const metadata: Metadata = {
  title: "Crew panel",
  description: "Cabin crew view of the simulated flight: seat-belt sign, service plan, crew rest, cabin lighting and announcements.",
};

export default function CrewPage() {
  return <CrewPanel />;
}
