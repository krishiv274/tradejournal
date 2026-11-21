import { zonedTimeToUtc } from '@tradejournal/core/time';

/**
 * `<input type="datetime-local">` gives a wall time with no zone ("2026-11-20T09:15").
 * Trades are entered in the account's time zone, so convert with that zone
 * (DST-aware), not the browser's. Returns '' for empty input so validation reports it.
 */
export function localInputToIso(value: string, timeZone: string): string {
  const m = value.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/);
  if (!m) return value;
  return zonedTimeToUtc(
    {
      year: +m[1]!,
      month: +m[2]!,
      day: +m[3]!,
      hour: +m[4]!,
      minute: +m[5]!,
      second: m[6] ? +m[6] : 0,
    },
    timeZone,
  ).toISOString();
}

/** The reverse, for editing: ISO instant → datetime-local value in the zone. */
export function isoToLocalInput(iso: string, timeZone: string): string {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    })
      .formatToParts(new Date(iso))
      .map((p) => [p.type, p.value]),
  );
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}:${parts.second}`;
}
