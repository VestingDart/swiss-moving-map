import { describe, it, expect } from "vitest";
import {
  casFromMach,
  densityRatio,
  iasFromTas,
  isaTemperatureC,
  machFromCas,
  machFromTas,
  pressureRatio,
  speedOfSoundKts,
  tasFromIas,
  tasFromMach,
  totalAirTemperatureC,
} from "./atmosphere";

describe("ISA temperature", () => {
  it("is 15 °C at sea level", () => {
    expect(isaTemperatureC(0)).toBe(15);
  });

  it("drops ~2 °C per 1000 ft in the troposphere", () => {
    expect(isaTemperatureC(10000)).toBeCloseTo(-4.81, 2);
  });

  it("is a constant −56.5 °C in the lower stratosphere", () => {
    expect(isaTemperatureC(36089)).toBeCloseTo(-56.5, 1);
    expect(isaTemperatureC(41000)).toBe(-56.5);
  });
});

describe("speed of sound", () => {
  it("is ~661.5 kt at sea level", () => {
    expect(speedOfSoundKts(0)).toBeCloseTo(661.47, 1);
  });

  it("is ~573.6 kt in the stratosphere", () => {
    expect(speedOfSoundKts(38000)).toBeCloseTo(573.6, 0);
  });
});

describe("Mach ↔ TAS", () => {
  it("Mach 0.84 at FL380 ≈ 482 kt TAS", () => {
    expect(tasFromMach(0.84, 38000)).toBeCloseTo(481.8, 0);
  });

  it("round-trips", () => {
    expect(machFromTas(tasFromMach(0.78, 33000), 33000)).toBeCloseTo(0.78, 9);
  });
});

describe("density and IAS", () => {
  it("density ratio is 1 at sea level and ~0.297 at the tropopause", () => {
    expect(densityRatio(0)).toBe(1);
    expect(densityRatio(36089)).toBeCloseTo(0.297, 2);
  });

  it("decreases monotonically with altitude", () => {
    let previous = 2;
    for (let h = 0; h <= 45000; h += 1000) {
      const sigma = densityRatio(h);
      expect(sigma).toBeLessThan(previous);
      previous = sigma;
    }
  });

  it("250 kt IAS at FL100 is roughly 290 kt TAS (the classic rule of thumb)", () => {
    expect(tasFromIas(250, 10000)).toBeGreaterThan(285);
    expect(tasFromIas(250, 10000)).toBeLessThan(295);
  });
});

describe("pressure and calibrated airspeed", () => {
  it("pressure ratio matches the ISA table (1013.25 / 696.8 / 226.3 hPa)", () => {
    expect(pressureRatio(0)).toBe(1);
    expect(pressureRatio(10000)).toBeCloseTo(696.8 / 1013.25, 3);
    expect(pressureRatio(36089)).toBeCloseTo(226.32 / 1013.25, 3);
  });

  it("CAS equals TAS at sea level", () => {
    expect(tasFromIas(150, 0)).toBeCloseTo(150, 6);
    expect(casFromMach(0.5, 0)).toBeCloseTo(tasFromMach(0.5, 0), 6);
  });

  it("matches airliner cruise values: M0.80 at FL350 ≈ 272 kt, M0.82 at FL380 ≈ 261 kt", () => {
    expect(casFromMach(0.8, 35000)).toBeCloseTo(271.9, 0);
    expect(casFromMach(0.82, 38000)).toBeCloseTo(260.9, 0);
  });

  it("is higher than the incompressible approximation TAS·√σ at high Mach", () => {
    const tas = tasFromMach(0.82, 38000);
    expect(casFromMach(0.82, 38000)).toBeGreaterThan(tas * Math.sqrt(densityRatio(38000)) + 10);
  });

  it("round-trips Mach ↔ CAS", () => {
    for (const alt of [0, 12_000, 30_000, 41_000]) {
      expect(machFromCas(casFromMach(0.78, alt), alt)).toBeCloseTo(0.78, 9);
    }
  });
});

describe("IAS from TAS and total air temperature", () => {
  it("inverts tasFromIas", () => {
    for (const alt of [0, 10_000, 37_000]) {
      expect(iasFromTas(tasFromIas(250, alt), alt)).toBeCloseTo(250, 9);
    }
  });

  it("shows a much lower IAS than TAS at cruise altitude", () => {
    // M0.82 at FL370 is about 470 kt TAS but only ~267 kt indicated.
    const ias = iasFromTas(tasFromMach(0.82, 37_000), 37_000);
    expect(ias).toBeGreaterThan(240);
    expect(ias).toBeLessThan(290);
  });

  it("adds ram heating: TAT equals SAT at rest and is ~28 °C warmer at M0.82 in the stratosphere", () => {
    expect(totalAirTemperatureC(-20, 0)).toBeCloseTo(-20, 9);
    const tat = totalAirTemperatureC(-56.5, 0.82);
    expect(tat - -56.5).toBeGreaterThan(25);
    expect(tat - -56.5).toBeLessThan(32);
  });
});
