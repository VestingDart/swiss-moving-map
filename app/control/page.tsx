import type { Metadata } from "next";
import { ControlPanel } from "@/components/control/control-panel";

export const metadata: Metadata = {
  title: "Flight control",
  description: "Development controller: plan, start and steer the simulated flight shown on every display.",
};

export default function ControlPage() {
  return <ControlPanel />;
}
