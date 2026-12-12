// Download-and-cache helper for the data build scripts.
//
// Every source is public domain or permissively licensed; see
// docs/data-sources.md for licenses and attribution.

import { mkdir, readFile, writeFile, access } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
export const CACHE_DIR = path.join(ROOT, ".cache", "data");

const NE = "https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson";

export const SOURCES = {
  ourairports: "https://raw.githubusercontent.com/davidmegginson/ourairports-data/main/airports.csv",
  mwgg: "https://raw.githubusercontent.com/mwgg/Airports/master/airports.json",
  places: `${NE}/ne_10m_populated_places.geojson`,
  countries: `${NE}/ne_50m_admin_0_countries.geojson`,
  land: `${NE}/ne_50m_land.geojson`,
  boundaries: `${NE}/ne_50m_admin_0_boundary_lines_land.geojson`,
  lakes: `${NE}/ne_50m_lakes.geojson`,
  lakesEurope: `${NE}/ne_10m_lakes_europe.geojson`,
  marine: `${NE}/ne_50m_geography_marine_polys.geojson`,
  regions: `${NE}/ne_10m_geography_regions_points.geojson`,
  peaks: `${NE}/ne_10m_geography_regions_elevation_points.geojson`,
  regionsPolys: `${NE}/ne_50m_geography_regions_polys.geojson`,
};

/** Returns the cached file for a source, downloading it first if needed. */
export async function source(name) {
  const url = SOURCES[name];
  if (!url) throw new Error(`Unknown source ${name}`);
  await mkdir(CACHE_DIR, { recursive: true });
  const file = path.join(CACHE_DIR, path.basename(new URL(url).pathname));
  try {
    await access(file);
  } catch {
    process.stdout.write(`  downloading ${url}\n`);
    const res = await fetch(url);
    if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
    await writeFile(file, Buffer.from(await res.arrayBuffer()));
  }
  return file;
}

export async function readJson(name) {
  return JSON.parse(await readFile(await source(name), "utf8"));
}

export async function readText(name) {
  return readFile(await source(name), "utf8");
}

/** Minimal RFC 4180 CSV parser (quoted fields, escaped quotes, CRLF). */
export function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else quoted = false;
      } else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") {
      row.push(field);
      field = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else field += c;
  }
  if (field !== "" || row.length) {
    row.push(field);
    rows.push(row);
  }
  const [header, ...data] = rows.filter((r) => r.length > 1);
  return data.map((r) => Object.fromEntries(header.map((h, i) => [h, r[i] ?? ""])));
}

/** Lower-case ASCII form of a name for fuzzy comparisons. */
export function normalizeName(name) {
  return (name ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** Great-circle distance in km. */
export function distanceKm(lat1, lng1, lat2, lng2) {
  const r = Math.PI / 180;
  const h =
    Math.sin(((lat2 - lat1) * r) / 2) ** 2 +
    Math.cos(lat1 * r) * Math.cos(lat2 * r) * Math.sin(((lng2 - lng1) * r) / 2) ** 2;
  return 2 * 6371 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

/** Rounds every coordinate of a GeoJSON geometry to `decimals` places. */
export function roundGeometry(geometry, decimals) {
  const f = 10 ** decimals;
  const round = (c) =>
    typeof c[0] === "number" ? [Math.round(c[0] * f) / f, Math.round(c[1] * f) / f] : c.map(round);
  return { type: geometry.type, coordinates: round(geometry.coordinates) };
}
