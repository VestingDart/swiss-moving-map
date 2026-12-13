import { describe, expect, it } from "vitest";
import { cityName, getAirport, searchAirports } from "./data";

describe("searchAirports", () => {
  it("finds airports by code, city in any language, and name", () => {
    expect(searchAirports("zrh")[0].iata).toBe("ZRH");
    expect(searchAirports("LSZH")[0].iata).toBe("ZRH");
    expect(searchAirports("Genf")[0].iata).toBe("GVA");
    expect(searchAirports("Ginevra")[0].iata).toBe("GVA");
    expect(searchAirports("changi")[0].iata).toBe("SIN");
  });

  it("ignores accents and case", () => {
    expect(searchAirports("zurich")[0].iata).toBe("ZRH");
    expect(searchAirports("ZÜRICH")[0].iata).toBe("ZRH");
  });

  it("puts the main hub first among airports of the same city", () => {
    expect(searchAirports("London")[0].iata).toBe("LHR");
    expect(searchAirports("New York")[0].iata).toBe("JFK");
    expect(searchAirports("Singa")[0].iata).toBe("SIN");
  });

  it("returns nothing for an empty query", () => {
    expect(searchAirports("  ")).toEqual([]);
  });
});

describe("airport data", () => {
  it("names the city an airport serves, in its own country", () => {
    expect(getAirport("BTH")?.city).toBe("Batam");
    expect(getAirport("CMF")?.city).not.toBe("Geneva");
    expect(getAirport("BSL")?.city).toBe("Basel");
  });

  it("has city names in the four cabin languages where they differ", () => {
    const gva = getAirport("GVA")!;
    expect(cityName(gva, "de")).toBe("Genf");
    expect(cityName(gva, "fr")).toBe("Genève");
    expect(cityName(gva, "it")).toBe("Ginevra");
    expect(cityName(gva, "en")).toBe("Geneva");
  });

  it("has an IANA time zone for every airport", () => {
    for (const code of ["ZRH", "JFK", "SIN", "NRT", "GRU"]) {
      expect(getAirport(code)?.timezone).toMatch(/^[A-Za-z]+\/[A-Za-z_]+/);
    }
  });
});
