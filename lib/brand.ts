// Branding knobs for the prototype, in one place.
//
// This is an unsolicited conceptual prototype. It deliberately uses no logos,
// trademarks or the Swiss cross — only a red accent and clean typography —
// and must always show the disclaimer below. Swap these values to re-skin the
// demo for any airline.

export const BRAND = {
  /** Product name shown in the UI. */
  productName: "Swiss Inflight Display",
  /** Short descriptor under the product name. */
  productTagline: "Moving-map concept",
  /** Two-letter airline designator used for simulated flight numbers. */
  airlineDesignator: "LX",
  /** Mandatory footer / about disclaimer on every user-facing page. */
  disclaimer:
    "Unsolicited conceptual prototype. Not affiliated with or endorsed by Swiss International Air Lines.",
  /** Mandatory, persistent disclaimer on every /cockpit page. */
  cockpitDisclaimer:
    "Demonstration prototype. Not a certified avionics system. Not approved for operational flight use.",
} as const;
