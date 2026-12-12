#!/usr/bin/env node
// Builds lib/airports/airports.json from open data:
//   - OurAirports (public domain): which airports, IATA/ICAO, names, elevation
//   - mwgg/Airports (MIT): IANA time zones
//   - Natural Earth populated places (public domain): the city an airport
//     serves, with its name in German, French, Italian and English
//
// Usage: node scripts/build-airports.mjs

import { writeFile } from "node:fs/promises";
import path from "node:path";
import { ROOT, distanceKm, normalizeName, parseCsv, readJson, readText } from "./lib/sources.mjs";

/** Airports always included (Swiss airports and a few that lack "scheduled" flags). */
const ALWAYS_INCLUDE = new Set(["ZRH", "GVA", "BSL", "LUG", "BRN", "SIR", "ACH"]);

/** Corrections for known errors in the sources. */
const TIMEZONE_OVERRIDES = { GVA: "Europe/Zurich", BSL: "Europe/Paris" };
const CITY_OVERRIDES = {
  BSL: "Basel",
  EWR: "Newark",
  BGY: "Bergamo",
  GIG: "Rio de Janeiro",
  SDU: "Rio de Janeiro",
  NCE: "Nice",
  FRA: "Frankfurt",
};

/** Shorter display names for a few countries. */
const COUNTRY_OVERRIDES = {
  US: "United States",
  CN: "China",
  RU: "Russia",
  KR: "South Korea",
  KP: "North Korea",
  CZ: "Czechia",
  GB: "United Kingdom",
};

const clean = (s) =>
  (s ?? "")
    .replace(/\s*\(.*?\)\s*/g, " ")
    .split(/[,/]/)[0]
    .replace(/\s+/g, " ")
    .trim();

async function main() {
  console.log("Building airports…");
  const oa = parseCsv(await readText("ourairports"));
  const mwgg = await readJson("mwgg");
  const places = (await readJson("places")).features.map((f) => f.properties);
  const countries = (await readJson("countries")).features.map((f) => f.properties);

  const countryName = new Map(Object.entries(COUNTRY_OVERRIDES));
  for (const c of countries) {
    const iso = c.ISO_A2_EH !== "-99" ? c.ISO_A2_EH : c.ISO_A2;
    if (iso && iso !== "-99" && !countryName.has(iso)) countryName.set(iso, c.NAME || c.NAME_EN);
  }

  const placeIndex = places
    .filter((p) => p.POP_MAX > 0)
    .map((p) => ({
      p,
      keys: new Set(
        [p.NAME, p.NAMEASCII, p.NAME_EN, p.NAMEALT, p.NAME_DE, p.NAME_FR, p.NAME_IT]
          .filter(Boolean)
          .flatMap((n) => String(n).split("|"))
          .map(normalizeName),
      ),
    }));

  const nearby = (lat, lng, radiusKm) =>
    placeIndex
      .map((e) => ({ ...e, d: distanceKm(lat, lng, e.p.LATITUDE, e.p.LONGITUDE) }))
      .filter((e) => e.d <= radiusKm);

  /** Natural Earth place in the airport's country (unknown codes are accepted). */
  const inCountry = (p, iso) => !p.ISO_A2 || p.ISO_A2 === "-99" || p.ISO_A2 === iso;

  /** Finds the Natural Earth place an airport serves. */
  function servedPlace(a, cityCandidates) {
    const near = nearby(a.lat, a.lng, 80);
    // Fallbacks 2 and 3 must not cross a border (Batam's airport is not Singapore's).
    const local = near.filter((e) => inCountry(e.p, a.country));
    // 1. A nearby place whose name matches the city from the airport data.
    for (const candidate of cityCandidates.map(normalizeName).filter(Boolean)) {
      const match = near
        .filter((e) => e.d <= 75 && e.keys.has(candidate))
        .sort((x, y) => y.p.POP_MAX - x.p.POP_MAX)[0];
      if (match) return { place: match.p, byName: true };
    }
    // 2. A nearby place whose name appears in the airport's name ("Milan Malpensa").
    const airportName = ` ${normalizeName(a.name)} `;
    const inName = local
      .filter((e) => [...e.keys].some((k) => k.length > 3 && airportName.includes(` ${k} `)))
      .sort((x, y) => y.p.POP_MAX - x.p.POP_MAX)[0];
    if (inName) return { place: inName.p, byName: false };
    // 3. A dominant metropolis within 70 km.
    const metro = local
      .filter((e) => e.d <= 70 && e.p.POP_MAX >= 500000)
      .sort((x, y) => y.p.POP_MAX / (1 + (y.d / 20) ** 2) - x.p.POP_MAX / (1 + (x.d / 20) ** 2))[0];
    if (metro) return { place: metro.p, byName: false };
    return null;
  }

  const out = [];
  const seen = new Set();
  for (const r of oa) {
    const iata = r.iata_code?.trim();
    if (!iata || iata.length !== 3 || seen.has(iata)) continue;
    const scheduled = r.scheduled_service === "yes";
    const include =
      ALWAYS_INCLUDE.has(iata) ||
      (scheduled && r.type === "large_airport") ||
      (scheduled && r.type === "medium_airport" && r.continent === "EU");
    if (!include) continue;

    const icao = r.icao_code || r.gps_code || r.ident;
    const m = mwgg[icao] ?? mwgg[r.ident] ?? Object.values(mwgg).find((x) => x.iata === iata);
    const timezone = TIMEZONE_OVERRIDES[iata] ?? m?.tz;
    if (!timezone) {
      console.warn(`  skipping ${iata}: no time zone`);
      continue;
    }

    const lat = Number(r.latitude_deg);
    const lng = Number(r.longitude_deg);
    const elevationFt = Number(r.elevation_ft || m?.elevation || 0);
    const rawCity = clean(r.municipality) || clean(m?.city) || iata;
    const served = servedPlace({ lat, lng, name: r.name, country: r.iso_country }, [
      CITY_OVERRIDES[iata],
      clean(m?.city),
      clean(r.municipality),
    ]);

    let city = CITY_OVERRIDES[iata] ?? rawCity;
    let cityNames;
    if (served) {
      const p = served.place;
      if (!CITY_OVERRIDES[iata] && !served.byName) city = p.NAME_EN || p.NAME;
      if (!CITY_OVERRIDES[iata] && served.byName && normalizeName(clean(m?.city)) === normalizeName(p.NAME)) {
        city = clean(m.city);
      }
      cityNames = {
        de: p.NAME_DE || undefined,
        fr: p.NAME_FR || undefined,
        it: p.NAME_IT || undefined,
        en: city,
      };
      for (const k of Object.keys(cityNames)) {
        if (!cityNames[k] || cityNames[k] === city || cityNames[k] === `${city} City`) delete cityNames[k];
      }
      if (Object.keys(cityNames).length === 0) cityNames = undefined;
    }

    seen.add(iata);
    out.push({
      iata,
      icao,
      name: r.name,
      city,
      ...(cityNames ? { cityNames } : {}),
      country: countryName.get(r.iso_country) ?? r.iso_country,
      countryCode: r.iso_country,
      position: { lat: Math.round(lat * 1e4) / 1e4, lng: Math.round(lng * 1e4) / 1e4 },
      elevationFt: Math.round(elevationFt),
      timezone,
    });
  }

  out.sort((a, b) => a.iata.localeCompare(b.iata));
  const file = path.join(ROOT, "lib/airports/airports.json");
  await writeFile(file, JSON.stringify(out) + "\n");
  console.log(`  wrote ${out.length} airports to ${path.relative(ROOT, file)}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
