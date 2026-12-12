#!/usr/bin/env node
// Builds the offline basemap in public/geo/ from Natural Earth (public domain).
//
// The moving map must work without internet — an aircraft cabin often has
// none — so every vector layer ships with the app:
//   land.json        land polygons (coastlines)
//   boundaries.json  country borders on land
//   lakes.json       lakes (Natural Earth 50m + the 10m European set for Swiss lakes)
//   areas.json       simplified country + sea polygons for "you are flying over …"
//   places.json      cities with DE/FR/IT/EN names and population
//   labels.json      label points for countries, oceans, regions and peaks
//
// Usage: node scripts/build-geodata.mjs

import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { ROOT, readJson, roundGeometry } from "./lib/sources.mjs";
import { labelPoint } from "./lib/polylabel.mjs";
import { simplifyPolygonGeometry } from "./lib/simplify.mjs";

const OUT_DIR = path.join(ROOT, "public", "geo");

const titleCase = (s) =>
  s
    .toLowerCase()
    .replace(/(^|[\s\-'(])([a-zà-ÿ])/g, (_, p, c) => p + c.toUpperCase())
    .replace(/\bMts\.?/g, "Mountains");

const capitalize = (s) => (s ? s.charAt(0).toLocaleUpperCase() + s.slice(1) : s);

/** Multilingual name properties, omitting translations equal to the default. */
function names(defaultName, de, fr, it) {
  defaultName = capitalize(defaultName);
  de = capitalize(de);
  fr = capitalize(fr);
  it = capitalize(it);
  const out = { n: defaultName };
  if (de && de !== defaultName) out.de = de;
  if (fr && fr !== defaultName) out.fr = fr;
  if (it && it !== defaultName) out.it = it;
  return out;
}

const fc = (features) => ({ type: "FeatureCollection", features });
const round = (x, d = 2) => Math.round(x * 10 ** d) / 10 ** d;

async function write(name, data) {
  const file = path.join(OUT_DIR, name);
  const json = JSON.stringify(data);
  await writeFile(file, json);
  console.log(`  ${name.padEnd(16)} ${(json.length / 1024).toFixed(0).padStart(5)} KB, ${data.features.length} features`);
}

/** Bounding box of Europe used to swap 50m lakes for the detailed 10m European set. */
const EUROPE = { minLng: -25, maxLng: 45, minLat: 34, maxLat: 72 };
const inEurope = ([lng, lat]) =>
  lng >= EUROPE.minLng && lng <= EUROPE.maxLng && lat >= EUROPE.minLat && lat <= EUROPE.maxLat;

/**
 * Shorter or more common display names for a few countries
 * (key: Natural Earth NAME_EN; value: [default, de, fr, it]).
 */
const COUNTRY_NAMES = {
  "People's Republic of China": ["China", "China", "Chine", "Cina"],
  Taiwan: ["Taiwan", "Taiwan", "Taïwan", "Taiwan"],
  "Democratic Republic of the Congo": ["DR Congo", "DR Kongo", "RD Congo", "RD del Congo"],
  "United States of America": ["United States", "Vereinigte Staaten", "États-Unis", "Stati Uniti"],
  Eswatini: ["Eswatini", "Eswatini", "Eswatini", "Eswatini"],
};

function countryNames(p) {
  const en = p.NAME_EN || p.NAME;
  const override = COUNTRY_NAMES[en];
  return override ? names(...override) : names(en, p.NAME_DE, p.NAME_FR, p.NAME_IT);
}

/** City display names (key: Natural Earth NAME_EN). */
const PLACE_NAMES = {
  "New York City": ["New York", "New York", "New York", "New York"],
};

/** Natural Earth splits the big oceans by hemisphere but translates both halves alike. */
const OCEAN_NAMES = {
  "North Atlantic Ocean": ["Nordatlantik", "Atlantique Nord", "Atlantico settentrionale"],
  "South Atlantic Ocean": ["Südatlantik", "Atlantique Sud", "Atlantico meridionale"],
  "North Pacific Ocean": ["Nordpazifik", "Pacifique Nord", "Pacifico settentrionale"],
  "South Pacific Ocean": ["Südpazifik", "Pacifique Sud", "Pacifico meridionale"],
  "Arctic Ocean": ["Nordpolarmeer", "Océan Arctique", "Mar Glaciale Artico"],
  "Southern Ocean": ["Südlicher Ozean", "Océan Austral", "Oceano Antartico"],
  "Indian Ocean": ["Indischer Ozean", "Océan Indien", "Oceano Indiano"],
};

function marineNames(p) {
  const name = /^[A-Z\s]+$/.test(p.name) ? titleCase(p.name) : p.name;
  const ocean = OCEAN_NAMES[name];
  return ocean ? names(name, ...ocean) : names(name, p.name_de, p.name_fr, p.name_it);
}

const MARINE_CLASSES = new Set(["ocean", "sea", "bay", "gulf", "strait", "channel", "sound"]);

const PHYSICAL_CLASSES = new Set([
  "Range/mtn",
  "Desert",
  "Plateau",
  "Basin",
  "Plain",
  "Tundra",
  "Geoarea",
  "Pen/cape",
  "Peninsula",
  "Delta",
  "Valley",
]);

async function main() {
  console.log("Building geodata…");
  await mkdir(OUT_DIR, { recursive: true });

  // ── Land & borders ─────────────────────────────────────────────────────────
  const land = await readJson("land");
  await write(
    "land.json",
    fc(land.features.map((f) => ({ type: "Feature", properties: {}, geometry: roundGeometry(f.geometry, 2) }))),
  );

  const boundaries = await readJson("boundaries");
  await write(
    "boundaries.json",
    fc(boundaries.features.map((f) => ({ type: "Feature", properties: {}, geometry: roundGeometry(f.geometry, 2) }))),
  );

  // ── Lakes ──────────────────────────────────────────────────────────────────
  const lakes50 = await readJson("lakes");
  const lakesEu = await readJson("lakesEurope");
  const firstPoint = (g) => (g.type === "Polygon" ? g.coordinates[0][0] : g.coordinates[0][0][0]);
  const lakeFeature = (f, decimals) => ({
    type: "Feature",
    properties: {
      ...names(f.properties.name_en || f.properties.name || "", f.properties.name_de, f.properties.name_fr, f.properties.name_it),
      r: f.properties.scalerank ?? 9,
    },
    geometry: roundGeometry(f.geometry, decimals),
  });
  await write(
    "lakes.json",
    fc([
      ...lakes50.features.filter((f) => !inEurope(firstPoint(f.geometry))).map((f) => lakeFeature(f, 2)),
      ...lakesEu.features.filter((f) => (f.properties.scalerank ?? 99) <= 12).map((f) => lakeFeature(f, 3)),
    ]),
  );

  // ── Areas: countries + seas, for "you are flying over …" lookups ─────────
  const countries = await readJson("countries");
  const marine = await readJson("marine");
  const areas = [];
  for (const f of countries.features) {
    const p = f.properties;
    const geometry = simplifyPolygonGeometry(f.geometry, 0.02, 0.0005);
    if (!geometry) continue;
    areas.push({
      type: "Feature",
      properties: {
        k: "country",
        iso: p.ISO_A2_EH !== "-99" ? p.ISO_A2_EH : p.ADM0_A3,
        ...countryNames(p),
      },
      geometry: roundGeometry(geometry, 2),
    });
  }
  for (const f of marine.features) {
    const p = f.properties;
    if (!p.name || !MARINE_CLASSES.has(p.featurecla)) continue;
    const geometry = simplifyPolygonGeometry(f.geometry, 0.03, 0.001);
    if (!geometry) continue;
    areas.push({
      type: "Feature",
      properties: { k: p.featurecla === "ocean" ? "ocean" : "sea", ...marineNames(p), r: p.scalerank },
      geometry: roundGeometry(geometry, 2),
    });
  }
  await write("areas.json", fc(areas));

  // ── Places ─────────────────────────────────────────────────────────────────
  const places = await readJson("places");
  const keep = places.features.filter((f) => {
    const p = f.properties;
    return p.SCALERANK <= 7 || p.ADM0CAP === 1 || p.POP_MAX >= 250000;
  });
  await write(
    "places.json",
    fc(
      keep
        .sort((a, b) => b.properties.POP_MAX - a.properties.POP_MAX)
        .map((f) => {
          const p = f.properties;
          return {
            type: "Feature",
            properties: {
              ...(PLACE_NAMES[p.NAME_EN] ? names(...PLACE_NAMES[p.NAME_EN]) : names(p.NAME_EN || p.NAME, p.NAME_DE, p.NAME_FR, p.NAME_IT)),
              pop: p.POP_MAX,
              r: p.SCALERANK,
              cap: p.ADM0CAP === 1 ? 1 : 0,
              iso: p.ISO_A2,
              z: round(p.MIN_ZOOM, 1),
            },
            geometry: { type: "Point", coordinates: [round(p.LONGITUDE, 3), round(p.LATITUDE, 3)] },
          };
        }),
    ),
  );

  // ── Label points ───────────────────────────────────────────────────────────
  const labels = [];
  for (const f of countries.features) {
    const p = f.properties;
    if (p.LABEL_X == null) continue;
    labels.push({
      type: "Feature",
      properties: {
        k: "country",
        ...countryNames(p),
        r: p.LABELRANK,
        z: round(p.MIN_LABEL, 1),
      },
      geometry: { type: "Point", coordinates: [round(p.LABEL_X), round(p.LABEL_Y)] },
    });
  }

  for (const f of marine.features) {
    const p = f.properties;
    if (!p.name || !MARINE_CLASSES.has(p.featurecla)) continue;
    const [lng, lat] = labelPoint(f.geometry);
    labels.push({
      type: "Feature",
      properties: {
        k: p.featurecla === "ocean" ? "ocean" : "sea",
        ...marineNames(p),
        r: p.scalerank,
        z: round(p.min_label ?? p.scalerank + 1, 1),
      },
      geometry: { type: "Point", coordinates: [round(lng), round(lat)] },
    });
  }

  const regions = await readJson("regionsPolys");
  for (const f of regions.features) {
    const p = f.properties;
    if (!PHYSICAL_CLASSES.has(p.FEATURECLA) || p.SCALERANK > 4) continue;
    const [lng, lat] = labelPoint(f.geometry);
    const name = p.NAME_EN || titleCase(p.NAME);
    labels.push({
      type: "Feature",
      properties: {
        k: p.FEATURECLA === "Range/mtn" ? "range" : "region",
        ...names(name, p.NAME_DE, p.NAME_FR, p.NAME_IT),
        r: p.SCALERANK,
        z: round(p.MIN_LABEL ?? p.SCALERANK + 1, 1),
      },
      geometry: { type: "Point", coordinates: [round(lng), round(lat)] },
    });
  }

  const peaks = await readJson("peaks");
  for (const f of peaks.features) {
    const p = f.properties;
    if (p.featurecla !== "mountain" || !p.elevation || p.scalerank > 6) continue;
    labels.push({
      type: "Feature",
      properties: {
        k: "peak",
        ...names(p.name_en || p.name, p.name_de, p.name_fr, p.name_it),
        r: p.scalerank,
        z: round(p.min_zoom ?? p.scalerank + 2, 1),
        ele: Math.round(p.elevation),
      },
      geometry: { type: "Point", coordinates: [round(p.long_x, 3), round(p.lat_y, 3)] },
    });
  }
  await write("labels.json", fc(labels));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
