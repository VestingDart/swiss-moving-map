import type { Metadata, Viewport } from "next";
import { SimulationRuntime } from "@/components/simulation-runtime";
import { BRAND } from "@/lib/brand";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: `${BRAND.productName} — ${BRAND.productTagline}`,
    template: `%s · ${BRAND.productName}`,
  },
  description:
    "A modern moving-map concept for the aircraft cabin, crew and cockpit: a 3D globe with day and night, live flight data in four languages, fully offline.",
};

export const viewport: Viewport = {
  themeColor: "#03050a",
  colorScheme: "dark",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="de" className="h-full">
      <body className="min-h-full antialiased">
        <SimulationRuntime />
        {children}
      </body>
    </html>
  );
}
