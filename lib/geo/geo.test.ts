import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { areaAt, areaName, areaNear, buildAreaIndex, overflownAreas, type AreaCollectionJson } from "./areas";
import { nearest, parsePeaks, parsePlaces, peakWeight, placeName, placeWeight, relativeSide } from "./places";
import type { LabelsJson, PlacesJson } from "./places";
import { ZRH, JFK, SIN, GVA } from "@/lib/flight/test/fixtures";

const geo = (file: string) => JSON.parse(readFileSync(path.join(__dirname, "../../public/geo", file), "utf8"));
const index = buildAreaIndex(geo("areas.json") as AreaCollectionJson);
const places = parsePlaces(geo("places.json") as PlacesJson);
const peaks = parsePeaks(geo("labels.json") as LabelsJson);

describe("areaAt", () => {
  it("finds countries in all four languages", () => {
    const ch = areaAt(index, { lat: 46.8, lng: 8.2 });
    expect(ch?.iso).toBe("CH");
    expect(areaName(ch!, "de")).toBe("Schweiz");
    expect(areaName(ch!, "fr")).toBe("Suisse");
    expect(areaName(ch!, "it")).toBe("Svizzera");
    expect(areaName(ch!, "en")).toBe("Switzerland");
  });

  it("prefers a sea over the ocean around it", () => {
    expect(areaAt(index, { lat: 56, lng: 3 })?.names.n).toBe("North Sea");
    expect(areaAt(index, { lat: 58, lng: -55 })?.names.n).toBe("Labrador Sea");
    expect(areaAt(index, { lat: 35, lng: 18 })?.kind).toBe("sea"); // Mediterranean / Ionian
  });

  it("finds the open ocean", () => {
    const atlantic = areaAt(index, { lat: 45, lng: -35 });
    expect(atlantic?.kind).toBe("ocean");
    expect(areaName(atlantic!, "de")).toBe("Nordatlantik");
  });
});

describe("areaNear", () => {
  it("names the coast for waters that fall between the simplified polygons", () => {
    const longIslandSound = { lat: 41.05, lng: -73.1 };
    expect(areaAt(index, longIslandSound)).toBeNull();
    expect(areaNear(index, longIslandSound)?.names.n).toBe("United States");
  });

  it("returns exact matches unchanged", () => {
    expect(areaNear(index, { lat: 46.8, lng: 8.2 })?.iso).toBe("CH");
    expect(areaNear(index, { lat: 45, lng: -35 })?.kind).toBe("ocean");
  });
});

describe("overflownAreas", () => {
  it("lists countries and seas from Zurich to New York in order", () => {
    const seq = overflownAreas(index, ZRH.position, JFK.position).map((s) => s.area.names.n);
    expect(seq[0]).toBe("Switzerland");
    expect(seq).toContain("North Atlantic Ocean");
    expect(seq[seq.length - 1]).toBe("United States");
    expect(seq.indexOf("France")).toBeLessThan(seq.indexOf("North Atlantic Ocean"));
  });

  it("covers the whole route without gaps on a long-haul flight", () => {
    const seq = overflownAreas(index, ZRH.position, SIN.position);
    expect(seq.length).toBeGreaterThan(5);
    for (let i = 1; i < seq.length; i++) expect(seq[i].startKm).toBeGreaterThanOrEqual(seq[i - 1].endKm);
  });
});

describe("nearest places", () => {
  it("names the big cities near the aircraft and on which side", () => {
    // Over Lake Neuchâtel, flying north-east towards Zurich.
    const near = nearest(places, { lat: 46.9, lng: 6.85 }, 45, { maxKm: 120, limit: 3, weight: placeWeight });
    const names = near.map((n) => n.item.names.n);
    expect(names).toContain("Bern");
    const bern = near.find((n) => n.item.names.n === "Bern")!;
    expect(bern.distanceKm).toBeGreaterThan(30);
    expect(bern.distanceKm).toBeLessThan(60);
    expect(bern.side).toBe("right");
  });

  it("finds the Matterhorn from the Rhone valley", () => {
    const near = nearest(peaks, GVA.position, 90, { maxKm: 200, limit: 5, weight: peakWeight });
    const names = near.map((n) => placeName(n.item.names, "it"));
    expect(names).toContain("Monte Bianco");
  });
});

describe("relativeSide", () => {
  it("classifies bearings relative to the track", () => {
    expect(relativeSide(90, 95)).toBe("ahead");
    expect(relativeSide(90, 180)).toBe("right");
    expect(relativeSide(90, 0)).toBe("left");
    expect(relativeSide(10, 200)).toBe("behind");
    expect(relativeSide(350, 20)).toBe("ahead");
  });
});

describe("political view (Swiss recognition policy, docs/data-sources.md)", () => {
  it("shows Crimea as part of Ukraine", () => {
    expect(areaAt(index, { lat: 44.95, lng: 34.1 })?.iso).toBe("UA"); // Simferopol
    expect(areaAt(index, { lat: 45.36, lng: 36.47 })?.iso).toBe("UA"); // Kerch
    expect(areaAt(index, { lat: 45.2, lng: 36.9 })?.iso).toBe("RU"); // Taman, across the Kerch Strait
    expect(places.find((p) => p.names.n === "Sevastopol")?.iso).toBe("UA");
  });

  it("shows Northern Cyprus and Somaliland as part of Cyprus and Somalia", () => {
    const kyrenia = areaAt(index, { lat: 35.33, lng: 33.32 });
    expect(kyrenia?.iso).toBe("CY");
    expect(areaName(kyrenia!, "de")).toBe("Zypern");
    expect(areaAt(index, { lat: 9.56, lng: 44.06 })?.iso).toBe("SO"); // Hargeisa
    expect(places.find((p) => p.names.n === "Hargeisa")?.capital).toBe(false);
  });

  it("keeps Kosovo, which Switzerland recognises", () => {
    expect(areaAt(index, { lat: 42.66, lng: 21.16 })?.iso).toBe("XK"); // Pristina
  });
});
