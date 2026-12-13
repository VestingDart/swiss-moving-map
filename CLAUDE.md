# CLAUDE.md

Project-specific instructions for Claude Code.

## Project Overview

**Swiss Inflight Display Prototype** — a modernized web-based moving map system for commercial aviation, with three zielgruppen-specific views: Cabin Display (passengers), Crew Panel (flight attendants), Cockpit Companion (pilots — EFB-companion style, NOT certified avionics). A fourth page, the Flight Control (`/control`), plans and steers the simulated flight; `/about` explains the concept.

All views read from a single simulated flight state. No real flight data APIs.

## Tech Stack

- Next.js 16 (App Router, Turbopack) — see "Next.js version gap" below
- React 19, TypeScript (strict mode)
- Tailwind CSS v4 (`@theme` tokens in `app/globals.css`)
- MapLibre GL JS 5 with the **globe projection** (maps, open-source)
- **Offline map data** — NASA imagery, Natural Earth geodata, OurAirports, self-hosted fonts, all under `public/` and `lib/`. No tile server, no API key (see `docs/data-sources.md`)
- Zustand (shared flight state)
- Framer Motion (animations)
- Lucide React (icons)
- Vitest (unit tests)

## Code Style

- **TypeScript strict** — no `any`, no `@ts-ignore` without a comment explaining why
- **Functional React** only, with hooks
- **Server Components by default**, Client Components only when needed (map, state, animations)
- **Tailwind** for styling — no CSS modules, no styled-components
- **File names:** kebab-case for files, PascalCase for component exports
- **Imports:** absolute paths via `@/` alias (configured in tsconfig)

## Architecture Rules

- **One source of truth** for flight state: `lib/stores/flight-store.ts` (Zustand)
- The simulation engine (`lib/flight/engine.ts`) is the ONLY thing that mutates flight state
- Views (cabin/crew/cockpit) are **read-only consumers** of the store
- Map rendering isolated in `components/map/` — other components don't touch MapLibre directly
- **Deterministic simulation:** everything is a pure function of the flight plan and the elapsed time (`lib/flight/plan.ts`, `performance.ts`, `simulate.ts`, `cabin-schedule.ts`, `nav-log.ts`, `sun-events.ts`). Never integrate state frame by frame — seeking must give the same result as playing.
- **Cross-window sync:** windows share only the small session in `lib/flight/session.ts` (route, departure, simulation clock) via localStorage + BroadcastChannel (`lib/flight/sync.ts`). Every window runs its own engine and computes the same state from it.
- Pure logic lives in `lib/` (flight, map camera and route geometry, airports, geo, i18n, time, units) and is unit-tested; components stay thin.
- Formulas and their design decisions are documented in `docs/math.md` (§2–§12); code comments point to the sections. Keep them in step when the math changes.

## Important Caveats

- **Next.js version gap:** This is Next.js 16, which may be newer than Claude's training. Before writing Next code, read the relevant guide in `node_modules/next/dist/docs/` (see `AGENTS.md`). Example: `next/image` uses `preload` / `loading="eager"`, `priority` is deprecated.
- **MapLibre vs Mapbox:** APIs are similar but NOT identical. Always reference MapLibre docs, not Mapbox.
- **No HTML `<form>` in interactive artifacts** if using the API inside artifacts later — use onClick handlers.
- **Offline first:** the displays must work without internet (an aircraft cabin often has none). Don't add runtime requests to external hosts — no CDNs, web fonts, tile or glyph servers. New data goes into `public/` or `lib/` via the scripts in `scripts/`, with its source and license in `docs/data-sources.md`.

## What NOT To Do

- Don't add a real flight data API (OpenSky, FlightAware). The simulation is the point.
- Don't add user auth. No login. It's a kiosk/display system.
- Don't use deprecated `pages/` router — App Router only.
- Don't commit `.env.local` or any API keys.
- Don't put MapLibre calls in Server Components — map is 100% client.
- **Don't build an admin dashboard.** A full admin/management UI is planned for a later phase, not MVP. For now, only the minimal `/control` dev-controller exists (used during development to start/stop the simulation).

> **3D globe — decision changed (December 2026):** the original rule "Don't build a 3D globe. 2D map only for MVP." was lifted by the project owner, who asked for a 3D globe. The map uses MapLibre's globe projection (still MapLibre, still `components/map/`). Don't replace it with a separate 3D engine.

## Cockpit View — Legal / Safety Rule

The Cockpit Companion view is a **demonstration prototype only**. It is **NOT** a certified avionics system. Every page under `/cockpit` MUST render a persistent, visible disclaimer:

> "Demonstration prototype. Not a certified avionics system. Not approved for operational flight use."

This is non-negotiable for the project's credibility and legal safety. It is rendered by `app/cockpit/layout.tsx` from `BRAND.cockpitDisclaimer` (`lib/brand.ts`) — keep it there.

## Swiss Branding

This project is an **unsolicited conceptual prototype**. It is **not affiliated with or endorsed by Swiss International Air Lines**. Every user-facing page should have this disclaimer in the footer or about section (`<Disclaimer />` from `components/shared/disclaimer.tsx`). Don't overclaim.

No airline logos, trademarks, livery or the Swiss cross — only a red accent and clean typography. Branding knobs live in `lib/brand.ts`.

## Testing

- Unit tests for pure logic with Vitest: `lib/**/*.test.ts` (route, phases, performance, simulate, atmosphere, sun, cabin schedule, nav log, camera, airports, geo, i18n, time, …). Test against known reference values where they exist.
- No component tests for MVP (time investment not worth it for a prototype)
- Manual testing via the `/control` dev route; `window.swissMovingMap` exposes the engine for scripted checks and screenshots (see README)

## Commit Style

- Conventional Commits: `feat:`, `fix:`, `refactor:`, `docs:`, `chore:`
- German or English OK in commit messages (project owner is German-speaking)

## When Stuck

If a task is ambiguous or would require significant guessing, **stop and ask** — don't scaffold 500 lines of speculative code.
