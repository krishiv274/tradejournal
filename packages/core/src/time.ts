/**
 * Calendar fields of an instant in an IANA time zone, via Intl (DST-aware, no
 * offset arithmetic). Used to bucket trades by local day, hour and weekday.
 */
export interface LocalParts {
  /** YYYY-MM-DD in the zone. */
  date: string;
  hour: number;
  minute: number;
  /** ISO weekday: 1 = Monday … 7 = Sunday. */
  weekday: number;
}

const WEEKDAY: Record<string, number> = { Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 };
const formatters = new Map<string, Intl.DateTimeFormat>();

function formatter(timeZone: string): Intl.DateTimeFormat {
  let f = formatters.get(timeZone);
  if (!f) {
    // Throws RangeError for unknown zones, which is what callers want.
    f = new Intl.DateTimeFormat('en-US', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      weekday: 'short',
      hourCycle: 'h23',
    });
    formatters.set(timeZone, f);
  }
  return f;
}

export function localParts(at: Date, timeZone: string): LocalParts {
  const parts: Record<string, string> = {};
  for (const p of formatter(timeZone).formatToParts(at)) parts[p.type] = p.value;
  return {
    date: `${parts.year}-${parts.month}-${parts.day}`,
    hour: Number(parts.hour),
    minute: Number(parts.minute),
    weekday: WEEKDAY[parts.weekday!]!,
  };
}

export function localDate(at: Date, timeZone: string): string {
  return localParts(at, timeZone).date;
}

const offsetFormatters = new Map<string, Intl.DateTimeFormat>();

/** Milliseconds the zone is ahead of UTC at `at` (e.g. +19 800 000 for Asia/Kolkata). */
export function zoneOffsetMs(at: Date, timeZone: string): number {
  let f = offsetFormatters.get(timeZone);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', {
      timeZone,
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hour: 'numeric',
      minute: 'numeric',
      second: 'numeric',
      hourCycle: 'h23',
    });
    offsetFormatters.set(timeZone, f);
  }
  const p: Record<string, number> = {};
  for (const part of f.formatToParts(at)) p[part.type] = Number(part.value);
  const asUtc = Date.UTC(p.year!, p.month! - 1, p.day!, p.hour!, p.minute!, p.second!);
  return asUtc - (at.getTime() - at.getUTCMilliseconds());
}

export interface WallTime {
  year: number;
  /** 1–12 */
  month: number;
  day: number;
  hour?: number;
  minute?: number;
  second?: number;
  millisecond?: number;
}

/**
 * The UTC instant of a wall-clock time in an IANA zone (DST-aware). A time that
 * falls in a spring-forward gap resolves to the instant after the gap; a time
 * repeated at fall-back resolves to its first (daylight-time) occurrence.
 */
export function zonedTimeToUtc(t: WallTime, timeZone: string): Date {
  const wall = Date.UTC(
    t.year,
    t.month - 1,
    t.day,
    t.hour ?? 0,
    t.minute ?? 0,
    t.second ?? 0,
    t.millisecond ?? 0,
  );
  // A zone changes offset at most once within ±12 h, so the offsets in force 12 h
  // before and after cover every case. A candidate is valid when it maps back to the
  // same wall time under its own offset.
  const before = zoneOffsetMs(new Date(wall - 12 * 3_600_000), timeZone);
  const after = zoneOffsetMs(new Date(wall + 12 * 3_600_000), timeZone);
  const valid = [before, after]
    .map((offset) => ({ offset, at: wall - offset }))
    .filter((c) => zoneOffsetMs(new Date(c.at), timeZone) === c.offset)
    .map((c) => c.at);
  if (valid.length === 0) return new Date(wall - before); // spring-forward gap → shift forward
  return new Date(Math.min(...valid)); // two valid = fall-back overlap → first occurrence
}
