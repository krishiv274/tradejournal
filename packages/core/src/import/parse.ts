import { zonedTimeToUtc } from '../time.js';

/** Thrown for a single bad value; importers turn it into a row error. */
export class ValueError extends Error {}

/** Order of day/month in ambiguous numeric dates like 03/04/2026. */
export type DayMonthOrder = 'DMY' | 'MDY';

const MONTHS: Record<string, number> = {
  jan: 1,
  feb: 2,
  mar: 3,
  apr: 4,
  may: 5,
  jun: 6,
  jul: 7,
  aug: 8,
  sep: 9,
  sept: 9,
  oct: 10,
  nov: 11,
  dec: 12,
};

interface DateParts {
  year: number;
  month: number;
  day: number;
}

function fullYear(y: number): number {
  return y < 100 ? 2000 + y : y;
}

function validDate(p: DateParts, raw: string): DateParts {
  const d = new Date(Date.UTC(p.year, p.month - 1, p.day));
  if (
    p.month < 1 ||
    p.month > 12 ||
    d.getUTCFullYear() !== p.year ||
    d.getUTCMonth() !== p.month - 1 ||
    d.getUTCDate() !== p.day
  ) {
    throw new ValueError(`invalid date "${raw}"`);
  }
  return p;
}

function parseDatePart(raw: string, order: DayMonthOrder): DateParts {
  const s = raw.trim();
  let m: RegExpMatchArray | null;
  // 2026-11-20, 2026.11.20, 2026/11/20
  if ((m = s.match(/^(\d{4})[-./](\d{1,2})[-./](\d{1,2})$/))) {
    return validDate({ year: +m[1]!, month: +m[2]!, day: +m[3]! }, raw);
  }
  // 20261120
  if ((m = s.match(/^(\d{4})(\d{2})(\d{2})$/))) {
    return validDate({ year: +m[1]!, month: +m[2]!, day: +m[3]! }, raw);
  }
  // 20-11-2026, 11/20/26 …
  if ((m = s.match(/^(\d{1,2})[-./](\d{1,2})[-./](\d{2}|\d{4})$/))) {
    const a = +m[1]!;
    const b = +m[2]!;
    const year = fullYear(+m[3]!);
    // Unambiguous when one part cannot be a month.
    const dmy = a > 12 ? true : b > 12 ? false : order === 'DMY';
    return validDate(dmy ? { year, month: b, day: a } : { year, month: a, day: b }, raw);
  }
  // 20-Nov-2026, 20 Nov 2026
  if ((m = s.match(/^(\d{1,2})[- ]([A-Za-z]{3,4})[- ,]+(\d{2}|\d{4})$/))) {
    const month = MONTHS[m[2]!.toLowerCase()];
    if (month) return validDate({ year: fullYear(+m[3]!), month, day: +m[1]! }, raw);
  }
  // Nov 20, 2026
  if ((m = s.match(/^([A-Za-z]{3,4})[a-z]* (\d{1,2}),? (\d{4})$/))) {
    const month = MONTHS[m[1]!.toLowerCase()];
    if (month) return validDate({ year: +m[3]!, month, day: +m[2]! }, raw);
  }
  throw new ValueError(`unrecognised date "${raw}"`);
}

interface TimeParts {
  hour: number;
  minute: number;
  second: number;
  millisecond: number;
}

function parseTimePart(raw: string): TimeParts {
  const s = raw.trim();
  if (s === '') return { hour: 0, minute: 0, second: 0, millisecond: 0 };
  // 09:31, 9:31:05.250, 9:31:05 AM — or compact 093105 / 0931 (IBKR)
  const m =
    s.match(/^(\d{1,2}):(\d{2})(?::(\d{2})(?:\.(\d{1,6}))?)?\s*([AaPp][Mm])?$/) ??
    s.match(/^(\d{2})(\d{2})(\d{2})?()()$/);
  if (!m) throw new ValueError(`unrecognised time "${raw}"`);
  let hour = +m[1]!;
  const minute = +m[2]!;
  const second = m[3] ? +m[3] : 0;
  const millisecond = m[4] ? Math.round(+`0.${m[4]}` * 1000) : 0;
  const meridiem = m[5]?.toLowerCase();
  if (meridiem) {
    if (hour < 1 || hour > 12) throw new ValueError(`invalid 12-hour time "${raw}"`);
    hour = (hour % 12) + (meridiem === 'pm' ? 12 : 0);
  }
  if (hour > 23 || minute > 59 || second > 59) throw new ValueError(`invalid time "${raw}"`);
  return { hour, minute, second, millisecond };
}

export interface DateTimeOptions {
  /** Zone the broker reports local times in (usually the account time zone). */
  timeZone: string;
  /** For ambiguous numeric dates. Default DMY (Indian/European brokers). */
  order?: DayMonthOrder;
}

/**
 * Parses a broker timestamp. Values with an explicit offset or Z are absolute;
 * anything else is a wall-clock time in `timeZone` (DST-aware). `time` may be
 * given separately when the export splits date and time into two columns.
 */
export function parseDateTime(date: string, opts: DateTimeOptions, time = ''): Date {
  const raw = `${date} ${time}`.trim();
  if (!raw) throw new ValueError('missing date');

  if (/[T ]\d{1,2}:\d{2}(:\d{2}(\.\d+)?)?\s*(Z|[+-]\d{2}:?\d{2})$/i.test(raw)) {
    // ISO 8601 with an offset: normalise "2026-11-20 09:20:15 -0500" → "…T09:20:15-05:00".
    const isoText = raw
      .replace(/^(\S+)\s+/, '$1T')
      .replace(/\s*([+-]\d{2}):?(\d{2})$/, '$1:$2')
      .replace(/\s*z$/i, 'Z');
    const ms = Date.parse(isoText);
    if (Number.isNaN(ms)) throw new ValueError(`unrecognised timestamp "${raw}"`);
    return new Date(ms);
  }

  // A separate time column is parsed on its own; otherwise split "date<sep>time"
  // where sep is T, space, comma or semicolon (IBKR "20261120;093105").
  let datePart = date.trim();
  let timePart = time.trim();
  const m = timePart
    ? null
    : datePart.match(
        /^(.*?\d)(?:[T;]|,?\s+)(\d{1,2}:\d{2}(?::\d{2}(?:\.\d+)?)?\s*(?:[AaPp][Mm])?|\d{6})$/,
      );
  if (m) {
    datePart = m[1]!;
    timePart = m[2]!;
  }
  const d = parseDatePart(datePart, opts.order ?? 'DMY');
  const t = parseTimePart(timePart);
  return zonedTimeToUtc({ ...d, ...t }, opts.timeZone);
}

/**
 * Parses a number as a decimal string: strips currency symbols, spaces and
 * thousands separators; "(12.50)" and trailing "-" mean negative.
 */
export function parseDecimal(raw: string, field = 'number'): string {
  let s = raw.trim().replace(/[₹$€£¥\s]|INR|USD/gi, '');
  let negative = false;
  if (/^\(.*\)$/.test(s)) {
    negative = true;
    s = s.slice(1, -1);
  }
  if (s.endsWith('-')) {
    negative = true;
    s = s.slice(0, -1);
  }
  s = s.replace(/,/g, '');
  if (s.startsWith('+')) s = s.slice(1);
  if (s.startsWith('-')) {
    negative = !negative;
    s = s.slice(1);
  }
  if (!/^\d+(\.\d+)?$|^\.\d+$/.test(s)) throw new ValueError(`invalid ${field} "${raw}"`);
  if (s.startsWith('.')) s = `0${s}`;
  const isZero = /^0*(\.0*)?$/.test(s);
  return negative && !isZero ? `-${s}` : s;
}

/** Strictly positive decimal (quantities, prices > 0 are checked by the engine). */
export function parsePositive(raw: string, field: string): string {
  const v = parseDecimal(raw, field);
  if (v.startsWith('-') || /^0*(\.0*)?$/.test(v))
    throw new ValueError(`${field} must be positive, got "${raw}"`);
  return v;
}

const BUY =
  /^(b|buy|bot|bought|long|purchase|buy to open|buy to close|buytoopen|buytoclose|bto|btc)$/;
const SELL =
  /^(s|sell|sld|sold|short|sale|sell short|sell to open|sell to close|selltoopen|selltoclose|sto|stc)$/;

export function parseSide(raw: string): 'BUY' | 'SELL' {
  const s = raw.trim().toLowerCase().replace(/[_-]/g, ' ');
  if (BUY.test(s)) return 'BUY';
  if (SELL.test(s)) return 'SELL';
  throw new ValueError(`unrecognised side "${raw}"`);
}

/** Prices may be 0 (an expired option) but never negative. */
export function parsePrice(raw: string): string {
  const v = parseDecimal(raw, 'price');
  if (v.startsWith('-')) throw new ValueError(`price must not be negative, got "${raw}"`);
  return v;
}

/** Absolute value of a fee/commission cell (brokers report costs as negatives or positives). */
export function parseFee(raw: string): string {
  return raw.trim() === '' ? '0' : parseDecimal(raw, 'fee').replace(/^-/, '');
}
