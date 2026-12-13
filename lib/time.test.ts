import { describe, expect, it } from "vitest";
import {
  calendarDayOffset,
  formatClock,
  formatDuration,
  formatDurationClock,
  formatUtcOffset,
  timeZoneOffsetMinutes,
  zonedParts,
  zonedTimeToUnix,
} from "./time";

const utc = (iso: string) => Date.parse(iso) / 1000;

describe("zonedParts / formatClock", () => {
  it("converts UTC to Zurich winter and summer time", () => {
    expect(formatClock(utc("2026-01-15T12:00:00Z"), "Europe/Zurich")).toBe("13:00");
    expect(formatClock(utc("2026-07-15T12:00:00Z"), "Europe/Zurich")).toBe("14:00");
  });

  it("handles half-hour zones and the date line", () => {
    expect(formatClock(utc("2026-01-15T12:00:00Z"), "Asia/Kolkata")).toBe("17:30");
    const p = zonedParts(utc("2026-01-15T23:30:00Z"), "Asia/Tokyo");
    expect([p.month, p.day, p.hour, p.minute]).toEqual([1, 16, 8, 30]);
  });

  it("prints midnight as 00, not 24", () => {
    expect(formatClock(utc("2026-01-15T23:00:00Z"), "Europe/Zurich")).toBe("00:00");
  });
});

describe("timeZoneOffsetMinutes", () => {
  it("follows daylight saving time", () => {
    expect(timeZoneOffsetMinutes(utc("2026-01-15T12:00:00Z"), "Europe/Zurich")).toBe(60);
    expect(timeZoneOffsetMinutes(utc("2026-07-15T12:00:00Z"), "Europe/Zurich")).toBe(120);
    expect(timeZoneOffsetMinutes(utc("2026-07-15T12:00:00Z"), "America/New_York")).toBe(-240);
    expect(timeZoneOffsetMinutes(utc("2026-07-15T12:00:00Z"), "UTC")).toBe(0);
  });
});

describe("zonedTimeToUnix", () => {
  it("is the inverse of zonedParts", () => {
    const t = zonedTimeToUnix({ year: 2026, month: 12, day: 12, hour: 13, minute: 5 }, "Europe/Zurich");
    expect(t).toBe(utc("2026-12-12T12:05:00Z"));
    const ny = zonedTimeToUnix({ year: 2026, month: 7, day: 1, hour: 8, minute: 0 }, "America/New_York");
    expect(ny).toBe(utc("2026-07-01T12:00:00Z"));
  });

  it("picks the earlier instant for ambiguous fall-back times", () => {
    // 25 Oct 2026, 02:30 happens twice in Zurich (CEST, then CET).
    const t = zonedTimeToUnix({ year: 2026, month: 10, day: 25, hour: 2, minute: 30 }, "Europe/Zurich");
    expect(t).toBe(utc("2026-10-25T00:30:00Z"));
  });

  it("moves times inside the spring-forward gap one hour later", () => {
    // 29 Mar 2026, 02:30 does not exist in Zurich; it reads as 03:30 CEST.
    const t = zonedTimeToUnix({ year: 2026, month: 3, day: 29, hour: 2, minute: 30 }, "Europe/Zurich");
    expect(t).toBe(utc("2026-03-29T01:30:00Z"));
    expect(formatClock(t, "Europe/Zurich")).toBe("03:30");
  });
});

describe("calendarDayOffset", () => {
  it("is +1 for an overnight flight landing the next local day", () => {
    // ZRH 22:40 local → SIN 16:55 local next day
    const dep = utc("2026-12-12T21:40:00Z");
    const arr = utc("2026-12-13T08:55:00Z");
    expect(calendarDayOffset(dep, "Europe/Zurich", arr, "Asia/Singapore")).toBe(1);
  });

  it("is 0 for a westbound day flight", () => {
    const dep = utc("2026-12-12T12:00:00Z"); // 13:00 ZRH
    const arr = utc("2026-12-12T21:00:00Z"); // 16:00 JFK
    expect(calendarDayOffset(dep, "Europe/Zurich", arr, "America/New_York")).toBe(0);
  });
});

describe("formatting", () => {
  it("formats durations", () => {
    expect(formatDuration(0)).toBe("0 min");
    expect(formatDuration(45 * 60)).toBe("45 min");
    expect(formatDuration(2 * 3600)).toBe("2 h");
    expect(formatDuration(7 * 3600 + 32 * 60 + 10)).toBe("7 h 32 min");
    expect(formatDuration(-60)).toBe("0 min");
    expect(formatDurationClock(7 * 3600 + 5 * 60)).toBe("7:05");
  });

  it("formats UTC offsets", () => {
    expect(formatUtcOffset(0)).toBe("UTC");
    expect(formatUtcOffset(60)).toBe("UTC+1");
    expect(formatUtcOffset(330)).toBe("UTC+5:30");
    expect(formatUtcOffset(-180)).toBe("UTC−3");
  });
});
