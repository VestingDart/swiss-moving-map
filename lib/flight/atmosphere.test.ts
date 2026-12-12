import { describe, it, expect } from "vitest";
import {
  densityRatio,
  isaTemperatureC,
  machFromTas,
  speedOfSoundKts,
  tasFromIas,
  tasFromMach,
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
