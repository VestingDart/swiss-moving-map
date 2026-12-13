<div align="center">

# Swiss Inflight Display

**A moving map for the whole aircraft — cabin, crew and flight deck — on a live 3D globe.**

Conceptual prototype · runs in the browser · works without an internet connection

**Unsolicited conceptual prototype. Not affiliated with or endorsed by Swiss International Air Lines.**

[![Next.js 16](https://img.shields.io/badge/Next.js-16-000000?logo=nextdotjs&logoColor=white)](https://nextjs.org)
[![React 19](https://img.shields.io/badge/React-19-149eca?logo=react&logoColor=white)](https://react.dev)
[![TypeScript strict](https://img.shields.io/badge/TypeScript-strict-3178c6?logo=typescript&logoColor=white)](tsconfig.json)
[![MapLibre GL JS 5](https://img.shields.io/badge/MapLibre_GL_JS-5_·_globe-396cb2)](https://maplibre.org)
[![Tests](https://img.shields.io/badge/tests-218_passing-2ea44f?logo=vitest&logoColor=white)](lib)
[![Offline](https://img.shields.io/badge/runs-offline-e5202e)](docs/data-sources.md)

<img src="docs/images/timelapse-zrh-sin.gif" width="100%" alt="Time-lapse of the cabin display on a night flight from Zurich to Singapore: boarding, takeoff, the globe turning from Europe at night to a sunlit Asia, and the arrival screen">

<sub>A whole night flight from Zurich to Singapore in twelve seconds: boarding, takeoff, Europe at night, sunrise over Central Asia, arrival in the afternoon.</sub>

</div>

---

**Contents:** [Highlights](#highlights) · [Cabin display](#cabin-display) · [Crew panel](#crew-panel) · [Cockpit companion](#cockpit-companion) · [Flight control](#flight-control) · [Any screen](#any-screen) · [Getting started](#getting-started) · [How it works](#how-it-works) · [Project structure](#project-structure) · [Data and credits](#data-and-credits) · [Legal](#legal)

## Highlights

- **3D globe with real day and night.** NASA imagery blended per pixel by the sun's actual position: city lights after dusk, a golden terminator, relief shading.
- **Fly anywhere.** Any two of about 1,400 airports. The great-circle route, a climb–cruise–descent profile, the aircraft type and a jet-stream wind follow from the route; westbound really takes longer.
- **Four languages.** The cabin rotates through German, French, Italian and English, with metric or imperial units and six camera views plus an automatic tour.
- **Crew panel.** Seat-belt sign, a service plan matched to flight length and local time, crew rest, cabin lighting scenes and PA reminders on one timeline.
- **Cockpit companion.** Nav log with oceanic-style checkpoints, a vertical profile, IAS/Mach/SAT/TAT from the standard atmosphere, OUT/OFF/ON/IN times and night time for the logbook. *Demonstration only.*
- **Every screen in sync.** Open the displays in separate windows of the same browser, one per screen: they move in lock-step.
- **Fully offline.** Imagery, geodata, airports and fonts ship with the app. No tile server, no API key, no external request.
- **Tested math.** 218 unit tests against known values; the formulas are documented in [`docs/math.md`](docs/math.md).

| Route | Display | For |
|---|---|---|
| `/` | **Cabin display** — full-screen moving map | passengers |
| `/crew` | **Crew panel** — flight phase, service, rest, lighting, announcements | cabin crew |
| `/cockpit` | **Cockpit companion** — EFB-style map, flight data, vertical profile, nav log, times | flight deck (demonstration only) |
| `/control` | **Flight control** — plan, start and steer the simulated flight | demo operator / development |
| `/about` | About the concept, the data and the disclaimers | everyone |

## Cabin display

The passenger screen: where we are, how long to go, what's outside. The facts rotate through four languages, and the camera tours six views of the globe, or stays on the one a screen is set to.

<table>
  <tr>
    <td width="50%"><img src="public/screenshots/cabin.jpg" alt="Overview camera: the whole route from Zurich to New York, in German"><br><sub><b>Overview</b> — the whole route at a glance. Zurich – New York, in German.</sub></td>
    <td width="50%"><img src="docs/images/cabin-globe-night.jpg" alt="Globe camera on a night flight to Singapore, with the lights of Europe and the Middle East"><br><sub><b>Globe</b> — follows the aircraft around the planet. Night flight to Singapore, in English.</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/images/cabin-follow.jpg" alt="Follow camera over the Persian Gulf, 28 minutes before Dubai, in French"><br><sub><b>Follow</b> — a 3D chase view. Over the Persian Gulf, 28 minutes before Dubai, in French.</sub></td>
    <td width="50%"><img src="docs/images/cabin-horizon.jpg" alt="Horizon camera over the Alps on the way to Rome, in Italian"><br><sub><b>Horizon</b> — the view out of the window, with the curve of the earth. Over the Alps to Rome, in Italian.</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/images/cabin-local.jpg" alt="Local camera over Switzerland shortly after takeoff from Zurich, in German"><br><sub><b>Local</b> — the region below. Climbing out of Zurich, in German.</sub></td>
    <td width="50%"><img src="docs/images/cabin-destination.jpg" alt="Destination camera over New York at night, 20 minutes before landing"><br><sub><b>Destination</b> — circles the arrival airport during the approach. New York, 20 minutes to go.</sub></td>
  </tr>
</table>

### Real day and night

The sun is computed for the aircraft's position, time and altitude: the night side of the globe glows with city lights, the terminator moves, and the cabin announces sunrise and sunset as they happen *at the aircraft*, not at the airports.

<img src="docs/images/cabin-sunrise.jpg" width="100%" alt="Horizon view at night over Turkmenistan with city lights and a card saying sunrise in five minutes, in Italian">
<sub><i>Alba tra 5 min</i> — sunrise in five minutes, seen from 40,000 ft on the night flight to Singapore.</sub>

### Boarding and arrival

<table>
  <tr>
    <td width="50%"><img src="docs/images/cabin-welcome.jpg" alt="Welcome screen during boarding, in German"><br><sub><b>Boarding</b> — <i>Willkommen an Bord</i>: departure, flight time, arrival, distance and aircraft.</sub></td>
    <td width="50%"><img src="docs/images/cabin-arrival.jpg" alt="Arrival screen in Singapore, in French"><br><sub><b>Arrival</b> — <i>Bienvenue à Singapour</i>: landing time and local time at the gate.</sub></td>
  </tr>
</table>

## Crew panel

Everything the cabin crew plans around, derived from the flight itself: the service plan follows flight length and local time, crew rest is split into groups, the cabin lighting follows the flight phase and the sun, and PA announcements and cabin checks sit on the same timeline.

<img src="docs/images/crew-night.jpg" width="100%" alt="Crew panel on the night flight to Singapore: rest with dimmed lights, crew rest group 1, sunrise at the aircraft in one hour, the flight timeline, upcoming items and time zones">
<sub>Night flight to Singapore, four hours in: lights dimmed, crew rest group 1, and the sun will rise during the rest. The panel suggests keeping the shades closed until the wake-up.</sub>

## Cockpit companion

An EFB-style companion for the flight deck: track-up, north-up and route maps, flight data from the standard atmosphere, a vertical profile with the outside light along the way, a great-circle nav log and the block times.

> **Demonstration prototype. Not a certified avionics system. Not approved for operational flight use.** Every cockpit page shows this banner.

<table>
  <tr>
    <td width="50%"><img src="public/screenshots/cockpit.jpg" alt="Cockpit companion during the descent into New York with the track-up 3D map"><br><sub><b>TRK-UP 3D</b> — descent into New York.</sub></td>
    <td width="50%"><img src="docs/images/cockpit-route.jpg" alt="Cockpit companion with the route map over the North Atlantic: checkpoints every 10 degrees, FL380, Mach .82"><br><sub><b>ROUTE</b> — mid-Atlantic at FL380 and M.82, checkpoints every 10° of longitude.</sub></td>
  </tr>
</table>

<details>
<summary><b>The full page</b> — nav log, OUT/OFF/ON/IN times, block, flight and night time</summary>
<br>
<img src="docs/images/cockpit-full.jpg" width="100%" alt="Full cockpit companion page over the Bay of Bengal: flight data, vertical profile, nav log with the active fix and the times panel">
</details>

## Flight control

Plan a flight between any two airports, check the briefing, start it and steer it: speed from 1× to 600×, pause, scrub the timeline, or jump to takeoff, top of descent, sunrise and more.

<img src="docs/images/control-preview.jpg" width="100%" alt="Flight control planning Zurich to San Francisco: route preview on the globe and the briefing with block time, cruise level, average wind, daylight and the countries along the way">
<sub>Planning Zurich – San Francisco: route preview and briefing, with the countries and seas along the way.</sub>

<table>
  <tr>
    <td width="50%"><img src="docs/images/control-search.jpg" alt="Airport search showing the London airports for the query Lon"><br><sub><b>Airport search</b> — about 1,400 airports by city, name or code, in four languages.</sub></td>
    <td width="50%"><img src="public/screenshots/control.jpg" alt="Flight control with a live flight, the timeline and the jump buttons"><br><sub><b>Live flight</b> — timeline with jumps to the moments that matter.</sub></td>
  </tr>
</table>

## Any screen

The same displays fit a seat-back screen, a crew tablet and a phone.

<img src="docs/images/phones.jpg" width="100%" alt="Cabin display, crew panel and cockpit companion on a phone">

<details>
<summary><b>Crew panel on a tablet</b></summary>
<br>
<img src="docs/images/crew-tablet.jpg" width="100%" alt="Crew panel on a tablet during the lunch service on the way to New York">
</details>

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

The images in this README were taken this way, with Playwright.

### Scripts

| Command | |
|---|---|
| `npm run dev` | development server |
| `npm run build`, `npm start` | production build and server |
| `npm test` | unit tests (Vitest) |
| `npm run typecheck` | TypeScript, strict |
| `npm run data` | rebuild the offline airport and map data ([details](docs/data-sources.md)) |

## How it works

Every window runs its own simulation engine. They share only a tiny session — route, departure time and simulation clock — and compute the same flight from it, so any window can jump anywhere in the flight and stay in step with the others.

```mermaid
flowchart LR
    control["Flight control"] -->|"start · seek · speed"| session[("Shared session<br/>route · departure · clock")]
    session -->|"localStorage +<br/>BroadcastChannel"| engine
    subgraph window ["In every window"]
        engine["Simulation engine<br/>state = f(plan, time)"] -->|"only writer"| store[("Zustand store")]
        store --> cabin["Cabin display"]
        store --> crew["Crew panel"]
        store --> cockpit["Cockpit companion"]
    end
```

The whole flight follows from two airports and a departure time, as pure functions that are unit-tested against known values:

```mermaid
flowchart LR
    input["Origin · destination<br/>off-block time"] --> plan["Flight plan<br/>great circle · aircraft<br/>cruise level · wind"]
    plan --> profile["Flight profile<br/>climb · cruise · descent<br/>in closed form"]
    profile --> state["State at time t<br/>position · altitude<br/>speeds · phase"]
    state --> sun["Sun<br/>day and night<br/>sunrise at the aircraft"]
    profile --> schedule["Cabin schedule<br/>service · rest<br/>lighting · seat belts"]
    profile --> navlog["Nav log<br/>checkpoints<br/>T/C · T/D"]
```

- **A flight plan, not a data feed.** Origin, destination and departure time produce the whole flight: great-circle route, aircraft type, cruise level, wind and a closed-form flight profile ([`docs/math.md`](docs/math.md) §2–§7).
- **Deterministic.** Position, altitude, speeds, the sun, the cabin schedule and the nav log are pure functions of the plan and the elapsed time. Seeking gives the same result as playing.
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
  screenshots/           Images for the About page
scripts/            Data build scripts (Node standard library only)
docs/
  math.md           The formulas, design decisions and sanity-bench values
  data-sources.md   Data sources, licenses and how to rebuild the data
  images/           Images for this README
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

Borders follow Switzerland's recognition policy rather than Natural Earth's de facto lines: Crimea is shown as part of Ukraine, and Northern Cyprus and Somaliland as parts of Cyprus and Somalia ([details](docs/data-sources.md#borders-and-disputed-areas)).

## Legal

This is an unsolicited, non-commercial conceptual prototype created for demonstration purposes only.
It is **not affiliated with, endorsed by, or sponsored by Swiss International Air Lines Ltd.** It uses no logos, trademarks or livery of any airline.
All flights, schedules and figures are simulated. The Cockpit Companion view is **not a certified avionics system** and is **not approved for operational flight use.**
