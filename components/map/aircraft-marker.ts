// DOM element for the aircraft symbol: a top-down airliner silhouette with a
// pulsing ring, or in the cockpit a plain yellow own-ship symbol. Styles live
// in app/globals.css (.aircraft-marker).

import type { MapVariant } from "./map-style";

const AIRLINER_PATH =
  "M32 3c2.2 0 3.2 2.5 3.2 6v15l24.8 12.5V40l-24.8-5.5-.2 15.5 8 6v3l-10.1-2.5L32 60l-.9-3.5L21 59v-3l8-6-.2-15.5L4 40v-3.5L28.8 24V9c0-3.5 1-6 3.2-6z";

export function createAircraftElement(variant: MapVariant = "cabin"): HTMLDivElement {
  const el = document.createElement("div");
  el.setAttribute("aria-hidden", "true");
  if (variant === "cockpit") {
    el.className = "aircraft-marker aircraft-marker--cockpit";
    el.innerHTML = `
    <svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg">
      <path d="${AIRLINER_PATH}" fill="#ffd23f" stroke="#000000" stroke-width="1.4" stroke-linejoin="round"/>
    </svg>`;
    return el;
  }
  el.className = "aircraft-marker";
  el.innerHTML = `
    <div class="aircraft-pulse"></div>
    <svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="aircraft-body" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="#ffffff"/>
          <stop offset="1" stop-color="#dfe5ee"/>
        </linearGradient>
      </defs>
      <rect x="16.6" y="28.6" width="4.4" height="8" rx="2" fill="#c9d1dc"/>
      <rect x="43" y="28.6" width="4.4" height="8" rx="2" fill="#c9d1dc"/>
      <path d="${AIRLINER_PATH}" fill="url(#aircraft-body)" stroke="#1b2433" stroke-width="0.8" stroke-linejoin="round"/>
      <path d="M32 50.5l-2.6 1.9h5.2z" fill="#e5202e"/>
    </svg>`;
  return el;
}
