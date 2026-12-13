// Time-zone aware formatting for the displays.
//
// All times in the simulation are UNIX seconds (UTC). Each airport carries
// its IANA time zone, and the browser's Intl API does the conversion — no
// time-zone database ships with the app.

export interface ZonedParts {
  year: number;
  month: number; // 1–12
  day: number;
  hour: number; // 0–23
  minute: number;
  second: number;
}

const partsFormatters = new Map<string, Intl.DateTimeFormat>();

function partsFormatter(timeZone: string): Intl.DateTimeFormat {
  let f = partsFormatters.get(timeZone);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", {
      timeZone,
      hourCycle: "h23",
      year: "numeric",
      month: "numeric",
      day: "numeric",
      hour: "numeric",
      minute: "numeric",
      second: "numeric",
    });
    partsFormatters.set(timeZone, f);
  }
  return f;
}

/** Wall-clock date and time in `timeZone` at the given instant. */
export function zonedParts(unixSec: number, timeZone: string): ZonedParts {
  const out: ZonedParts = { year: 1970, month: 1, day: 1, hour: 0, minute: 0, second: 0 };
  for (const part of partsFormatter(timeZone).formatToParts(new Date(Math.floor(unixSec) * 1000))) {
    if (part.type in out) out[part.type as keyof ZonedParts] = Number(part.value);
  }
  return out;
}

/** Offset of `timeZone` from UTC at the given instant, in minutes (Zurich in winter: 60). */
export function timeZoneOffsetMinutes(unixSec: number, timeZone: string): number {
  const p = zonedParts(unixSec, timeZone);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) / 1000;
  return Math.round((asUtc - Math.floor(unixSec)) / 60);
}

/**
 * The instant at which the wall clock in `timeZone` shows the given local
 * date and time. Times that do not exist (skipped by a DST change) resolve to
 * the instant one offset later; ambiguous times resolve to the earlier one.
 */
export function zonedTimeToUnix(
  local: { year: number; month: number; day: number; hour: number; minute: number },
  timeZone: string,
): number {
  const naive = Date.UTC(local.year, local.month - 1, local.day, local.hour, local.minute) / 1000;
  const before = timeZoneOffsetMinutes(naive - 86_400, timeZone);
  const offsets = new Set([before, timeZoneOffsetMinutes(naive, timeZone), timeZoneOffsetMinutes(naive + 86_400, timeZone)]);
  const valid = [...offsets]
    .map((offset) => naive - offset * 60)
    .filter((t) => timeZoneOffsetMinutes(t, timeZone) * 60 === naive - t);
  if (valid.length) return Math.min(...valid);
  // Inside a DST gap: read the wall clock with the offset in force before it.
  return naive - before * 60;
}

const pad2 = (n: number) => String(n).padStart(2, "0");

/** "14:05" — 24-hour clock in the given zone. */
export function formatClock(unixSec: number, timeZone: string, withSeconds = false): string {
  const p = zonedParts(unixSec, timeZone);
  return withSeconds ? `${pad2(p.hour)}:${pad2(p.minute)}:${pad2(p.second)}` : `${pad2(p.hour)}:${pad2(p.minute)}`;
}

/** "14:05" in UTC. */
export function formatUtcClock(unixSec: number, withSeconds = false): string {
  return formatClock(unixSec, "UTC", withSeconds);
}

/** "UTC+1", "UTC+5:30", "UTC−3" */
export function formatUtcOffset(offsetMinutes: number): string {
  if (offsetMinutes === 0) return "UTC";
  const sign = offsetMinutes > 0 ? "+" : "−";
  const abs = Math.abs(offsetMinutes);
  const h = Math.floor(abs / 60);
  const m = abs % 60;
  return `UTC${sign}${h}${m ? `:${pad2(m)}` : ""}`;
}

/**
 * Difference in calendar days between two instants, each seen in its own
 * zone: +1 when a flight lands "the next day" local time.
 */
export function calendarDayOffset(fromUnix: number, fromZone: string, toUnix: number, toZone: string): number {
  const a = zonedParts(fromUnix, fromZone);
  const b = zonedParts(toUnix, toZone);
  const dayA = Date.UTC(a.year, a.month - 1, a.day) / 86_400_000;
  const dayB = Date.UTC(b.year, b.month - 1, b.day) / 86_400_000;
  return Math.round(dayB - dayA);
}

/** "7:32" (hours:minutes), negative values clamp to 0:00. */
export function formatDurationClock(seconds: number): string {
  const total = Math.max(0, Math.round(seconds / 60));
  return `${Math.floor(total / 60)}:${pad2(total % 60)}`;
}

/** "7 h 32 min", "45 min", "0 min" — compact duration used on every display. */
export function formatDuration(seconds: number): string {
  const total = Math.max(0, Math.round(seconds / 60));
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (h === 0) return `${m} min`;
  return m === 0 ? `${h} h` : `${h} h ${pad2(m)} min`;
}

/** Same instant formatted as a weekday and date in the given zone and locale ("Sa., 12. Dez."). */
export function formatDate(unixSec: number, timeZone: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, { timeZone, weekday: "short", day: "numeric", month: "short" }).format(
    new Date(unixSec * 1000),
  );
}
