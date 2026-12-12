import type { SVGProps } from "react";

/** Seat-belt sign: a seated passenger with a lap belt (no such icon in Lucide). */
export function SeatbeltIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>
      <circle cx="12" cy="4.5" r="2.2" />
      <path d="M8.5 21v-6.5a3.5 3.5 0 0 1 7 0V21" />
      <path d="M7 13.5h10" strokeWidth={2.6} />
      <path d="M9.5 9.5 12 13.5l2.5-4" />
    </svg>
  );
}

/** Top-down airliner, pointing up (north). */
export function AirlinerIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 64 64" aria-hidden="true" {...props}>
      <path
        fill="currentColor"
        d="M32 3c2.2 0 3.2 2.5 3.2 6v15l24.8 12.5V40l-24.8-5.5-.2 15.5 8 6v3l-10.1-2.5L32 60l-.9-3.5L21 59v-3l8-6-.2-15.5L4 40v-3.5L28.8 24V9c0-3.5 1-6 3.2-6z"
      />
    </svg>
  );
}

/** Product mark: a red tile with a flight arc — deliberately not an airline logo. */
export function BrandMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
      <rect width="32" height="32" rx="7" fill="#e5202e" />
      <path d="M7 22c4-9 12-13 18-12" fill="none" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" strokeDasharray="0.1 4.2" />
      <circle cx="7" cy="22" r="2.2" fill="#fff" />
      <path d="M22.5 7.5 26 10l-3.2 2.8" fill="none" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
