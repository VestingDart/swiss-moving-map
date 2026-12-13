import type { Metadata } from "next";
import { CockpitCompanion } from "@/components/cockpit/cockpit-companion";

export const metadata: Metadata = {
  title: "Cockpit companion",
  description:
    "EFB-style companion view of the simulated flight: flight data, vertical profile, navigation log and block times. Demonstration prototype, not a certified avionics system.",
};

export default function CockpitPage() {
  return <CockpitCompanion />;
}
