import { describe, it, expect } from "vitest";
import {
  clockElapsed,
  clockPause,
  clockResume,
  clockSeek,
  clockSetSpeed,
  createClock,
  MAX_SPEED,
} from "./clock";

describe("SimClock", () => {
  const t0 = 1_700_000_000_000;

  it("advances at `speed` simulated seconds per wall-clock second", () => {
    const clock = createClock(t0, 60);
    expect(clockElapsed(clock, t0)).toBe(0);
    expect(clockElapsed(clock, t0 + 1000)).toBe(60);
    expect(clockElapsed(clock, t0 + 10_000)).toBe(600);
  });

  it("is frozen while paused and continues without a jump after resume", () => {
    const paused = clockPause(createClock(t0, 10), t0 + 5000);
    expect(clockElapsed(paused, t0 + 5000)).toBe(50);
    expect(clockElapsed(paused, t0 + 60_000)).toBe(50);
    const resumed = clockResume(paused, t0 + 60_000);
    expect(clockElapsed(resumed, t0 + 60_000)).toBe(50);
    expect(clockElapsed(resumed, t0 + 61_000)).toBe(60);
  });

  it("changing the speed does not jump the elapsed time", () => {
    const clock = createClock(t0, 10);
    const faster = clockSetSpeed(clock, 100, t0 + 2000);
    expect(clockElapsed(faster, t0 + 2000)).toBe(20);
    expect(clockElapsed(faster, t0 + 3000)).toBe(120);
  });

  it("seeks to an absolute position and keeps running from there", () => {
    const seeked = clockSeek(createClock(t0, 2), 3600, t0 + 1000);
    expect(clockElapsed(seeked, t0 + 1000)).toBe(3600);
    expect(clockElapsed(seeked, t0 + 2000)).toBe(3602);
  });

  it("clamps to [0, maxSec]", () => {
    const clock = createClock(t0, 1000);
    expect(clockElapsed(clock, t0 - 10_000)).toBe(0);
    expect(clockElapsed(clock, t0 + 1e9, 5000)).toBe(5000);
    expect(clockElapsed(clockSeek(clock, -50, t0), t0)).toBe(0);
  });

  it("clamps the speed to a sane range", () => {
    expect(createClock(t0, 1e9).speed).toBe(MAX_SPEED);
    expect(createClock(t0, Number.NaN).speed).toBe(1);
  });

  it("pausing twice or resuming a running clock is a no-op", () => {
    const running = createClock(t0, 5);
    expect(clockResume(running, t0 + 100)).toBe(running);
    const paused = clockPause(running, t0 + 1000);
    expect(clockPause(paused, t0 + 2000)).toBe(paused);
  });
});
