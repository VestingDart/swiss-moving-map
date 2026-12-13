# Swiss Inflight Display — Conceptual Prototype

A modern moving-map system for the whole aircraft: a 3D globe with real day and night for the passengers, a service and cabin timeline for the crew, and an EFB-style companion for the flight deck. All of them show the same simulated flight, run in the browser and work without an internet connection.

**Unsolicited conceptual prototype. Not affiliated with or endorsed by Swiss International Air Lines.**

![Cabin display: flight LX 184 from Zurich to New York over the North Atlantic, with Europe already at night](public/screenshots/cabin.jpg)

## Highlights

- **3D globe with real day and night.** NASA imagery blended per pixel by the sun's actual position: city lights after dusk, a golden terminator, relief shading.
- **Fly anywhere.** Any two of about 1,400 airports. The great-circle route, a climb–cruise–descent profile, the aircraft type and a jet-stream wind follow from the route; westbound really takes longer.
- **Four languages.** The cabin rotates through German, French, Italian and English, with metric or imperial units and six camera views plus an automatic tour.
- **Crew panel.** Seat-belt sign, a service plan matched to flight length and local time, crew rest, cabin lighting scenes and PA reminders on one timeline.
- **Cockpit companion.** Nav log with oceanic-style checkpoints, a vertical profile, IAS/Mach/SAT/TAT from the standard atmosphere, OUT/OFF/ON/IN times and night time for the logbook. *Demonstration only.*
- **Every screen in sync.** Open the displays in separate windows of the same browser, one per screen: they move in lock-step.
- **Fully offline.** Imagery, geodata, airports and fonts ship with the app. No tile server, no API key, no external request.
- **Tested math.** 215 unit tests against known values; the formulas are documented in [`docs/math.md`](docs/math.md).

## The displays

| Route | Display | For |
|---|---|---|
| `/` | **Cabin display** — full-screen moving map | passengers |
| `/crew` | **Crew panel** — flight phase, service, rest, lighting, announcements | cabin crew |
| `/cockpit` | **Cockpit companion** — EFB-style map, flight data, vertical profile, nav log, times | flight deck (demonstration only) |
| `/control` | **Flight control** — plan, start and steer the simulated flight | demo operator / development |
| `/about` | About the concept, the data and the disclaimers | everyone |

<table>
  <tr>
    <td width="50%"><img src="public/screenshots/crew.jpg" alt="Crew panel: lunch service in progress and the flight timeline"><br><sub><b>Crew panel</b> — lunch service in progress, timeline with service, crew rest and cabin lighting</sub></td>
    <td width="50%"><img src="public/screenshots/cockpit.jpg" alt="Cockpit companion during the descent into New York"><br><sub><b>Cockpit companion</b> — descent into New York: track-up 3D map, flight data, vertical profile</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="public/screenshots/control.jpg" alt="Flight control with airport pickers, featured routes and the live flight"><br><sub><b>Flight control</b> — any route, departure time and speed; scrub or jump through the flight</sub></td>
    <td width="50%"><img src="public/screenshots/cabin-globe.jpg" alt="Cabin display with the globe camera"><br><sub><b>Cabin display</b> — globe camera; the facts rotate through four languages</sub></td>
  </tr>
</table>

## Getting started

```bash
npm install
npm run dev
```

1. Open [localhost:3000/control](http://localhost:3000/control), pick a route (or one of the featured routes) and press **Start flight**.
2. Open [the cabin display](http://localhost:3000/), [the crew panel](http://localhost:3000/crew) and [the cockpit companion](http://localhost:3000/cockpit) in other windows. They all follow the flight.
3. Steer from the flight control: speed from 1× to 600×, pause, scrub the timeline or jump to takeoff, top of descent, sunrise and more. Keyboard: <kbd>Space</kbd> plays and pauses, <kbd>←</kbd>/<kbd>→</kbd> step 5 minutes, with <kbd>Shift</kbd> 30 minutes.

No environment variables or API keys are needed.

### Kiosk settings

The cabin display remembers its settings per screen and accepts them in the URL, for kiosk set-ups:

```
/?lang=fr&units=imperial&camera=follow
```

| Parameter | Values |
|---|---|
| `lang` | `auto` (rotates DE → FR → IT → EN), `de`, `fr`, `it`, `en` |
| `units` | `metric`, `imperial` |
| `camera` | `auto` (tour), `overview`, `globe`, `follow`, `horizon`, `local`, `destination` |

### Scripting a demo

Every page exposes the engine on `window.swissMovingMap`, for demo scripts and screenshots:

```js
const { engine, getAirport } = window.swissMovingMap;
engine.start(getAirport("ZRH"), getAirport("JFK"), {
  departureUnix: Date.parse("2026-12-12T13:40:00Z") / 1000, // off-block
  elapsedSec: 3 * 3600, // start three hours into the timeline
  speed: 60,
});
engine.seek(5 * 3600); // jump, in seconds since boarding started
```

### Scripts

| Command | |
|---|---|
| `npm run dev` | development server |
| `npm run build`, `npm start` | production build and server |
| `npm test` | unit tests (Vitest) |
| `npm run typecheck` | TypeScript, strict |
| `npm run data` | rebuild the offline airport and map data ([details](docs/data-sources.md)) |

## How it works

```
 flight control ──start/seek/speed──▶ session ──localStorage + BroadcastChannel──▶ every window
                                         │
                       route + departure + simulation clock
                                         │
                                         ▼
 flight plan (great circle, profile, wind) ──▶ engine (tick) ──▶ Zustand store ──▶ cabin · crew · cockpit
```

- **A flight plan, not a data feed.** Origin, destination and departure time produce the whole flight: great-circle route, aircraft type, cruise level, wind and a closed-form flight profile ([`docs/math.md`](docs/math.md) §2–§7).
- **Deterministic.** Position, altitude, speeds, the sun, the cabin schedule and the nav log are pure functions of the plan and the elapsed time. Windows share only a tiny session (route, departure, simulation clock) and compute the same state from it, so any window can jump anywhere in the flight.
- **One source of truth.** The simulation engine (`lib/flight/engine.ts`) is the only writer of the Zustand store (`lib/stores/flight-store.ts`); the displays only read it.
- **The map is isolated.** Everything that touches MapLibre lives in `components/map/`: the globe component, the controller that moves the aircraft and the camera once per frame, the map style, and a web worker that renders the day/night imagery tiles. The camera director itself is pure math in `lib/map/camera.ts`.

## Project structure

```
app/
  (cabin)/          Cabin display (/)
  crew/             Crew panel
  cockpit/          Cockpit companion (layout with the mandatory disclaimer)
  control/          Flight control
  about/            About page
components/
  cabin/ crew/ cockpit/ control/   Display-specific components
  map/              MapLibre globe, camera, style, day/night tile worker (client-only)
  shared/           Disclaimer, icons, shared styles
lib/
  flight/           Pure flight logic, all unit-tested:
    route.ts          great-circle math (Haversine, bearing, Slerp, cruise level)
    performance.ts    flight profile (legs, closed form), aircraft, wind
    plan.ts           flight plan: route + profile + phases + flight number
    simulate.ts       flight state at any instant
    atmosphere.ts     ISA, Mach, calibrated airspeed, TAT
    sun.ts            solar position, elevation
    sun-events.ts     sunrise/sunset from the aircraft, night time
    cabin-schedule.ts seat belts, service, crew rest, lighting, announcements
    nav-log.ts        checkpoints, T/C, T/D, vertical profile
    engine.ts         the simulation engine (only writer of the store)
    session.ts, clock.ts, sync.ts   shared session and cross-window sync
  stores/           Zustand store (single source of truth)
  airports/         Airport data and search
  geo/              "You are flying over …" lookup
  map/              Camera director and route geometry (pure, tested)
  i18n.ts, time.ts, units.ts
public/
  imagery/ geo/ fonts/   Offline map data and fonts
  screenshots/           Images for this README and the About page
scripts/            Data build scripts (Node standard library only)
docs/
  math.md           The formulas, design decisions and sanity-bench values
  data-sources.md   Data sources, licenses and how to rebuild the data
```

## Tech stack

- **Next.js 16** (App Router), **React 19**, **TypeScript** (strict)
- **Tailwind CSS v4**
- **MapLibre GL JS 5** with the globe projection — no tile server, no API key
- **Zustand** for the shared flight state, **Framer Motion** for transitions, **Lucide** icons
- **Vitest** for the pure logic
- Fonts: **Inter** for the interface, **B612** (designed by Airbus for cockpit displays) for the cockpit companion

## Data and credits

Imagery NASA Visible Earth and NASA Earth Observatory · map data Natural Earth · airports OurAirports, time zones mwgg/Airports · rendering MapLibre GL JS. All data is public domain or openly licensed; see [`docs/data-sources.md`](docs/data-sources.md).

## Legal

This is an unsolicited, non-commercial conceptual prototype created for demonstration purposes only.
It is **not affiliated with, endorsed by, or sponsored by Swiss International Air Lines Ltd.** It uses no logos, trademarks or livery of any airline.
All flights, schedules and figures are simulated. The Cockpit Companion view is **not a certified avionics system** and is **not approved for operational flight use.**
