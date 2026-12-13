import { describe, expect, it } from "vitest";
import { LANGS, MESSAGES, PHASE_LABELS, formatNumber, t } from "./i18n";
import { altitude, distance, flightLevel, speed, temperature } from "./units";

describe("i18n", () => {
  it("has every string in every language", () => {
    const keys = Object.keys(MESSAGES.de).sort();
    for (const lang of LANGS) {
      expect(Object.keys(MESSAGES[lang]).sort()).toEqual(keys);
      for (const key of keys) expect(MESSAGES[lang][key as keyof typeof MESSAGES.de]).not.toBe("");
      expect(Object.keys(PHASE_LABELS[lang])).toHaveLength(9);
    }
  });

  it("fills placeholders", () => {
    expect(t("de", "welcomeTo", { city: "Zürich" })).toBe("Willkommen in Zürich");
    expect(t("fr", "landingIn", { duration: "42 min" })).toBe("Atterrissage dans 42 min");
    expect(t("en", "welcomeTo")).toBe("Welcome to {city}");
  });

  it("groups digits the Swiss way", () => {
    expect(formatNumber("de", 11278)).toBe("11’278");
    expect(formatNumber("en", 11278)).toBe("11,278");
  });
});

describe("units", () => {
  it("formats altitude, speed, distance and temperature", () => {
    expect(altitude("en", 37000, "metric")).toEqual({ value: "11,280", unit: "m" });
    expect(altitude("en", 37004, "imperial")).toEqual({ value: "37,000", unit: "ft" });
    expect(speed("en", 480, "metric")).toEqual({ value: "889", unit: "km/h" });
    expect(speed("en", 480, "imperial")).toEqual({ value: "552", unit: "mph" });
    expect(distance("en", 6320.4, "metric")).toEqual({ value: "6,320", unit: "km" });
    expect(temperature("en", -56.5, "metric")).toEqual({ value: "−56", unit: "°C" });
    expect(temperature("en", 20, "imperial")).toEqual({ value: "68", unit: "°F" });
  });

  it("formats flight levels", () => {
    expect(flightLevel(37000)).toBe("FL370");
    expect(flightLevel(9500)).toBe("9500 ft");
    expect(flightLevel(18000)).toBe("FL180");
  });
});
