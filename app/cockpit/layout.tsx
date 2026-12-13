import { TriangleAlert } from "lucide-react";
import { BRAND } from "@/lib/brand";

/**
 * Every page under /cockpit shows the safety disclaimer in a bar that stays
 * on screen while scrolling (CLAUDE.md: "Cockpit View — Legal / Safety Rule").
 */
export default function CockpitLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <div
        role="note"
        className="sticky top-0 z-50 flex items-center justify-center gap-2 bg-[#ffb02e] px-4 py-2 text-center font-cockpit text-[13px] font-bold text-black"
      >
        <TriangleAlert className="size-4 shrink-0" aria-hidden="true" />
        {BRAND.cockpitDisclaimer}
      </div>
      {children}
    </>
  );
}
