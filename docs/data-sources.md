# Data sources and licenses

The moving map works **fully offline**: an aircraft cabin often has no
internet, and a kiosk display must never show an empty map. Every map layer,
image and font ships with the app under `public/` or `lib/`. The generated
files are committed, so a normal `npm install && npm run dev` needs no data
download.

| What | Files | Source | License |
| --- | --- | --- | --- |
| Airports (IATA/ICAO, position, elevation) | `lib/airports/airports.json` | [OurAirports](https://ourairports.com/data/) | Public domain |
| Airport time zones (IANA) | `lib/airports/airports.json` | [mwgg/Airports](https://github.com/mwgg/Airports) | MIT |
| Land, borders, lakes, countries, seas, cities, regions, peaks | `public/geo/*.json` | [Natural Earth](https://www.naturalearthdata.com/) via [nvkelso/natural-earth-vector](https://github.com/nvkelso/natural-earth-vector) | Public domain |
| Day imagery ("Blue Marble") | `public/imagery/earth-day.jpg` | NASA Visible Earth, as packaged in [three-globe](https://github.com/vasturiano/three-globe) example assets | NASA imagery: public domain; package: MIT |
| Night lights ("Black Marble") | `public/imagery/earth-night.jpg` | NASA Earth Observatory, as packaged in three-globe | NASA imagery: public domain; package: MIT |
| Relief (height map) | `public/imagery/earth-topology.png` | NASA, as packaged in three-globe | NASA imagery: public domain; package: MIT |
| UI and map font: Inter | `public/fonts/inter-*.woff2` | [Inter](https://rsms.me/inter/) via Fontsource | SIL Open Font License 1.1 (`public/fonts/LICENSE-Inter.txt`) |
| Cockpit font: B612 / B612 Mono | `public/fonts/b612-*.woff2` | [B612](https://github.com/polarsys/b612), designed by Airbus and Intactile for cockpit displays | SIL Open Font License 1.1 (`public/fonts/LICENSE-B612.txt`) |

NASA material is not subject to copyright in the United States; NASA asks for
credit ("NASA Visible Earth / NASA Earth Observatory") and that its insignia
is not used. Natural Earth asks for nothing but appreciates the credit
"Made with Natural Earth".

The in-app attribution (bottom right of the map and the About page) credits
Natural Earth, NASA, OurAirports and MapLibre.

## Rebuilding the data

```bash
npm run data           # both steps below
npm run data:airports  # → lib/airports/airports.json
npm run data:geo       # → public/geo/*.json
```

Downloads are cached in `.cache/data/` (git-ignored). The build scripts live in
`scripts/` and only use Node's standard library.

### Airports (`scripts/build-airports.mjs`)

* Every large airport with scheduled service, every medium airport with
  scheduled service in Europe, and all Swiss airports (about 1,400 in total).
* City names come from the nearest Natural Earth populated place that the
  airport serves, with German, French and Italian names where they differ
  ("Genf / Genève / Ginevra", "Mailand", "Tokio").
* Manual overrides fix the few cases the heuristics get wrong (Basel-Mulhouse
  uses `Europe/Paris` because the EuroAirport is on French soil; Geneva uses
  `Europe/Zurich`).

### Geodata (`scripts/build-geodata.mjs`)

* `land.json`, `boundaries.json` – Natural Earth 1:50m, coordinates rounded to
  0.01° (about 1 km).
* `lakes.json` – 1:50m lakes worldwide plus the detailed 1:10m European set,
  so Lake Zurich, Lake Geneva and Lake Lucerne are on the map.
* `areas.json` – simplified country and sea polygons for the
  "you are flying over …" read-out.
* `places.json` – about 5,700 cities with population and DE/FR/IT/EN names.
* `labels.json` – label points for countries, oceans, seas, mountain ranges,
  regions and peaks. Ocean and region labels sit on the polygon's pole of
  inaccessibility (`scripts/lib/polylabel.mjs`).

#### Borders and disputed areas

Natural Earth draws the *de facto* situation. A display for a Swiss airline
should follow Switzerland's recognition policy instead, so the build applies
this view to borders, country areas, labels and places:

| Natural Earth (de facto) | Shown here | Why |
|---|---|---|
| Crimea as part of Russia | Part of Ukraine; the line across the Perekop isthmus is dropped | Switzerland does not recognise the annexation |
| Northern Cyprus as a country | Part of Cyprus; the Green Line is dropped | Not recognised by Switzerland |
| Somaliland as a country | Part of Somalia; its border with Somalia is dropped | Not recognised by Switzerland |
| Kosovo as a country | Unchanged | Recognised by Switzerland |

The rules are the `MERGED_COUNTRIES`, `CRIMEA_BOX` and `DROPPED_BOUNDARIES`
tables at the top of the script. The build stops with an error if a new Natural
Earth release no longer matches them, and `lib/geo/geo.test.ts` checks the
result. Other contested lines (Kashmir, Western Sahara and others) are drawn as
Natural Earth draws them. A real deployment would take its political view from
the airline.
