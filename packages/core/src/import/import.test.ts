import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { money } from '../money.js';
import { zonedTimeToUtc, zoneOffsetMs } from '../time.js';
import { detectDelimiter, parseCsv } from './csv.js';
import { FUTURES_POINT_VALUE, futuresRoot, pointValue } from './brokers/futures.js';
import { indianInstrument } from './brokers/india.js';
import { metaTraderContract } from './brokers/metatrader.js';
import { genericImporter, suggestMapping } from './generic.js';
import { defineImporter } from './importer.js';
import {
  detectImporter,
  findImporter,
  importSheet,
  IMPORTERS,
  indianFillFromApi,
  indianSegment,
} from './index.js';
import {
  parseDateTime,
  parseDecimal,
  parseFee,
  parsePositive,
  parsePrice,
  parseSide,
  ValueError,
} from './parse.js';
import { columnIndex, normalizeHeader, toTable } from './table.js';

const iso = (d: Date) => d.toISOString();

describe('zonedTimeToUtc', () => {
  it('converts plain wall times with fixed and DST offsets', () => {
    expect(
      iso(zonedTimeToUtc({ year: 2026, month: 11, day: 20, hour: 9, minute: 15 }, 'Asia/Kolkata')),
    ).toBe('2026-11-20T03:45:00.000Z');
    expect(
      iso(
        zonedTimeToUtc({ year: 2026, month: 7, day: 1, hour: 9, minute: 30 }, 'America/New_York'),
      ),
    ).toBe('2026-07-01T13:30:00.000Z');
    expect(iso(zonedTimeToUtc({ year: 2026, month: 1, day: 1 }, 'UTC'))).toBe(
      '2026-01-01T00:00:00.000Z',
    );
  });

  it('just after spring-forward is exact (03:30 EDT)', () => {
    expect(
      iso(
        zonedTimeToUtc({ year: 2026, month: 3, day: 8, hour: 3, minute: 30 }, 'America/New_York'),
      ),
    ).toBe('2026-03-08T07:30:00.000Z');
  });

  it('a wall time inside the spring-forward gap moves forward', () => {
    expect(
      iso(
        zonedTimeToUtc({ year: 2026, month: 3, day: 8, hour: 2, minute: 30 }, 'America/New_York'),
      ),
    ).toBe('2026-03-08T07:30:00.000Z');
    expect(
      iso(zonedTimeToUtc({ year: 2026, month: 3, day: 29, hour: 1, minute: 30 }, 'Europe/London')),
    ).toBe('2026-03-29T01:30:00.000Z');
  });

  it('an ambiguous fall-back wall time resolves to its first occurrence', () => {
    expect(
      iso(
        zonedTimeToUtc({ year: 2026, month: 11, day: 1, hour: 1, minute: 30 }, 'America/New_York'),
      ),
    ).toBe('2026-11-01T05:30:00.000Z');
    expect(
      iso(zonedTimeToUtc({ year: 2026, month: 10, day: 25, hour: 1, minute: 30 }, 'Europe/London')),
    ).toBe('2026-10-25T00:30:00.000Z');
  });

  it('reports zone offsets', () => {
    expect(zoneOffsetMs(new Date('2026-11-20T00:00:00Z'), 'Asia/Kolkata')).toBe(19_800_000);
    expect(zoneOffsetMs(new Date('2026-11-20T00:00:00.500Z'), 'America/New_York')).toBe(
      -18_000_000,
    );
  });
});

describe('parseCsv', () => {
  it('handles quotes, escaped quotes, embedded newlines and CRLF', () => {
    const text =
      String.fromCharCode(0xfeff) + 'a,b,c\r\n1,"x, y","say ""hi"""\r\n2,"multi\nline",\r\n\r\n';
    expect(parseCsv(text)).toEqual([
      ['a', 'b', 'c'],
      ['1', 'x, y', 'say "hi"'],
      ['2', 'multi\nline', ''],
    ]);
  });

  it('detects semicolon and tab delimiters, and CR-only line endings', () => {
    expect(detectDelimiter('a;b;c\n1;2;3')).toBe(';');
    expect(parseCsv('a\tb\r1\t2')).toEqual([
      ['a', 'b'],
      ['1', '2'],
    ]);
    expect(detectDelimiter('"a;b",c')).toBe(',');
  });

  it('keeps a trailing row without a newline', () => {
    expect(parseCsv('a,b\n1,2')).toEqual([
      ['a', 'b'],
      ['1', '2'],
    ]);
  });
});

describe('tables', () => {
  it('normalises headers', () => {
    expect(normalizeHeader('Trade Price (₹)')).toBe('tradeprice');
    expect(normalizeHeader('Buy/Sell')).toBe('buysell');
  });

  it('finds the header row below report titles and skips blank rows', () => {
    const t = toTable([['Report'], ['Name', 'Qty'], ['A', '1'], ['', ''], ['B', '2']], (h) =>
      h.includes('qty'),
    );
    expect(t.header).toEqual(['Name', 'Qty']);
    expect(t.rows).toEqual([
      { line: 3, cells: ['A', '1'] },
      { line: 5, cells: ['B', '2'] },
    ]);
    expect(columnIndex(t.header, ['quantity', 'QTY'])).toBe(1);
    expect(columnIndex(t.header, ['nope'])).toBe(-1);
    expect(toTable([]).header).toEqual([]);
  });
});

describe('parseDateTime', () => {
  const ist = { timeZone: 'Asia/Kolkata' };
  it.each([
    ['2026-11-20T09:20:15', '2026-11-20T03:50:15.000Z'],
    ['2026-11-20 09:20', '2026-11-20T03:50:00.000Z'],
    ['2026.11.20 09:20:15', '2026-11-20T03:50:15.000Z'],
    ['20261120;092015', '2026-11-20T03:50:15.000Z'],
    ['20261120', '2026-11-19T18:30:00.000Z'],
    ['20-11-2026 09:20:15', '2026-11-20T03:50:15.000Z'],
    ['20-Nov-2026 9:20:15 AM', '2026-11-20T03:50:15.000Z'],
    ['20 Nov 2026 12:05 PM', '2026-11-20T06:35:00.000Z'],
    ['Nov 20, 2026 12:00 AM', '2026-11-19T18:30:00.000Z'],
    ['2026-11-20T09:20:15.250', '2026-11-20T03:50:15.250Z'],
    ['2026-11-20T03:50:15Z', '2026-11-20T03:50:15.000Z'],
    ['2026-11-20T09:20:15+05:30', '2026-11-20T03:50:15.000Z'],
    ['2026-11-20 09:20:15 -0500', '2026-11-20T14:20:15.000Z'],
  ])('%s', (input, expected) => {
    expect(iso(parseDateTime(input, ist))).toBe(expected);
  });

  it('uses the day/month order only when ambiguous', () => {
    expect(iso(parseDateTime('03/04/2026', { timeZone: 'UTC', order: 'DMY' }))).toBe(
      '2026-04-03T00:00:00.000Z',
    );
    expect(iso(parseDateTime('03/04/2026', { timeZone: 'UTC', order: 'MDY' }))).toBe(
      '2026-03-04T00:00:00.000Z',
    );
    expect(iso(parseDateTime('13/04/26', { timeZone: 'UTC', order: 'MDY' }))).toBe(
      '2026-04-13T00:00:00.000Z',
    );
    expect(iso(parseDateTime('04/13/2026', { timeZone: 'UTC' }))).toBe('2026-04-13T00:00:00.000Z');
  });

  it('accepts a separate time column', () => {
    expect(iso(parseDateTime('20-11-2026', ist, '09:31:05'))).toBe('2026-11-20T04:01:05.000Z');
  });

  it.each([
    ['', /missing date/],
    ['31-11-2026', /invalid date/],
    ['2026-13-01', /invalid date/],
    ['someday', /unrecognised date/],
    ['20-Foo-2026', /unrecognised date/],
    ['2026-11-20 25:00', /invalid time/],
    ['2026-11-20 13:00 PM', /invalid 12-hour time/],
    ['2026-11-20T99:99:99Z', /unrecognised timestamp/],
  ])('rejects %j', (input, message) => {
    expect(() => parseDateTime(input, ist)).toThrow(message);
  });

  it('rejects a malformed time column', () => {
    expect(() => parseDateTime('2026-11-20', ist, 'noon')).toThrow(/unrecognised time/);
  });
});

describe('numbers and sides', () => {
  it.each([
    ['1,234.50', '1234.50'],
    ['₹ 2,450.50', '2450.50'],
    ['$-4.08', '-4.08'],
    ['(12.50)', '-12.50'],
    ['12.5-', '-12.5'],
    ['+7', '7'],
    ['.5', '0.5'],
    ['-0.00', '0.00'],
    ['1,00,000 INR', '100000'],
  ])('parseDecimal(%j) = %s', (input, out) => {
    expect(parseDecimal(input)).toBe(out);
  });

  it('rejects junk, zero quantities and negative prices', () => {
    expect(() => parseDecimal('12a')).toThrow(ValueError);
    expect(() => parsePositive('0', 'quantity')).toThrow(/positive/);
    expect(() => parsePositive('-3', 'quantity')).toThrow(/positive/);
    expect(parsePrice('0')).toBe('0');
    expect(() => parsePrice('-1')).toThrow(/negative/);
    expect(parseFee('')).toBe('0');
    expect(parseFee('-1.30')).toBe('1.30');
  });

  it.each([
    ['BUY', 'BUY'],
    ['b', 'BUY'],
    ['Bot', 'BUY'],
    ['buy_to_open', 'BUY'],
    ['SLD', 'SELL'],
    ['Sell Short', 'SELL'],
    ['s', 'SELL'],
  ])('parseSide(%j)', (input, side) => {
    expect(parseSide(input)).toBe(side);
  });

  it('rejects unknown sides (MT5 "in"/"out" is direction, not side)', () => {
    expect(() => parseSide('in')).toThrow(/side/);
    expect(() => parseSide('hold')).toThrow(/side/);
  });
});

describe('instrument helpers', () => {
  it('classifies Indian symbols and products', () => {
    expect(indianInstrument('NIFTY26NOVFUT').assetClass).toBe('FUTURE');
    expect(indianInstrument('NIFTY26NOV24500CE').assetClass).toBe('OPTION');
    expect(indianInstrument('BANKNIFTY', 'FUTIDX').assetClass).toBe('FUTURE');
    expect(indianInstrument('X', 'NFO-OPT').assetClass).toBe('OPTION');
    expect(indianInstrument('SBIN').kind).toBe('EQUITY');
    expect(indianSegment('EQUITY', 'INTRADAY')).toBe('EQUITY_INTRADAY');
    expect(indianSegment('EQUITY', 'DELIVERY')).toBe('EQUITY_DELIVERY');
    expect(indianSegment('FUTURES', 'DELIVERY')).toBe('FUTURES');
    expect(indianSegment('OPTIONS', 'INTRADAY')).toBe('OPTIONS');
  });

  it('resolves futures roots and point values', () => {
    expect(futuresRoot('ES 12-26')).toBe('ES');
    expect(futuresRoot('MNQH27')).toBe('MNQ');
    expect(futuresRoot('6EZ6')).toBe('6E');
    expect(futuresRoot('WEIRD')).toBe('WEIRD');
    expect(pointValue('ESZ6', { timeZone: 'UTC' })).toBe(FUTURES_POINT_VALUE.ES);
    expect(pointValue('ZZZ6', { timeZone: 'UTC', multipliers: { ZZ: '7' } })).toBe('7');
    expect(() => pointValue('ZZZ6', { timeZone: 'UTC' })).toThrow(/unknown contract/);
  });

  it('sizes MetaTrader contracts', () => {
    const o = { timeZone: 'UTC' };
    expect(metaTraderContract('EURUSD.pro', o)).toEqual({
      multiplier: '100000',
      assetClass: 'FOREX',
    });
    expect(metaTraderContract('XAUUSDm', o).multiplier).toBe('100');
    expect(metaTraderContract('XAGUSD', o).multiplier).toBe('5000');
    expect(metaTraderContract('US30', o)).toEqual({ multiplier: '1', assetClass: 'CFD' });
    expect(metaTraderContract('US30', { ...o, multipliers: { US30: '10' } }).multiplier).toBe('10');
  });
});

describe('detection and dispatch', () => {
  it('every importer has a unique id and is findable', () => {
    const ids = IMPORTERS.map((i) => i.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(findImporter(id)?.id).toBe(id);
    expect(findImporter('nope')).toBeUndefined();
  });

  it('returns a file-level error for unknown files and importers', () => {
    const sheet = [
      ['foo', 'bar'],
      ['1', '2'],
    ];
    expect(detectImporter(sheet)).toBeNull();
    expect(
      importSheet(sheet, { importer: 'auto' }, { timeZone: 'UTC' }).errors[0]!.message,
    ).toMatch(/Could not recognise/);
    expect(
      importSheet(sheet, { importer: 'nope' }, { timeZone: 'UTC' }).errors[0]!.message,
    ).toMatch(/Unknown importer/);
    expect(
      importSheet(sheet, { importer: 'generic' }, { timeZone: 'UTC' }).errors[0]!.message,
    ).toMatch(/needs a column mapping/);
  });

  it('a named importer refuses a file that is not its format', () => {
    const result = importSheet([['a', 'b']], { importer: 'zerodha' }, { timeZone: 'UTC' });
    expect(result.errors[0]).toMatchObject({ line: 0 });
    expect(result.errors[0]!.message).toMatch(/Not a Zerodha/);
    expect(findImporter('mt4')!.parse([['x']], { timeZone: 'UTC' }).errors[0]!.message).toMatch(
      /Not a MetaTrader 4/,
    );
  });

  it('rethrows programming errors instead of hiding them as row errors', () => {
    const broken = defineImporter({
      id: 'broken',
      label: 'Broken',
      hint: '',
      columns: { a: ['a'] },
      required: ['a'],
      row: () => {
        throw new TypeError('bug');
      },
    });
    expect(() => broken.parse([['a'], ['1']], { timeZone: 'UTC' })).toThrow(TypeError);
  });

  it('reports a row that yields no symbol', () => {
    const blank = defineImporter({
      id: 'blank',
      label: 'Blank',
      hint: '',
      columns: { a: ['a'], b: ['b'] },
      required: ['a'],
      row: ({ get }) => ({
        symbol: get('b'),
        side: 'BUY',
        quantity: '1',
        price: '1',
        executedAt: new Date(0),
      }),
    });
    const r = blank.parse(
      [
        ['a', 'a'],
        ['1', '2'],
      ],
      { timeZone: 'UTC' },
    );
    expect(r.errors[0]).toMatchObject({
      line: 2,
      message: 'missing symbol',
      raw: { a: '1', 'a (2)': '2' },
    });
  });
});

describe('IBKR activity statement variant', () => {
  it('infers side from signed quantity, skips totals, defaults class and multiplier', () => {
    const r = findImporter('ibkr')!.parse(
      [
        ['Symbol', 'Date/Time', 'Quantity', 'T. Price', 'Comm/Fee'],
        ['MSFT', '2026-11-20, 09:31:05', '10', '420.10', '-1.00'],
        ['MSFT', '2026-11-20, 10:00:00', '-10', '421.00', '-1.00'],
        ['Total', '', '', '', '-2.00'],
        ['', '', '', '', ''],
      ],
      { timeZone: 'America/New_York' },
    );
    expect(r.errors).toEqual([]);
    expect(r.skipped).toBe(1);
    expect(
      r.executions.map((e) => [e.side, e.quantity, e.assetClass, e.multiplier, e.fees]),
    ).toEqual([
      ['BUY', '10', 'EQUITY', '1', '1.00'],
      ['SELL', '10', 'EQUITY', '1', '1.00'],
    ]);
    expect(r.executions[0]!.externalId.startsWith('ibkr:g:')).toBe(true);
  });

  it('thinkorswim futures rows and single-leg options carry no leg group', () => {
    const r = findImporter('thinkorswim')!.parse(
      [
        [
          'Exec Time',
          'Spread',
          'Side',
          'Qty',
          'Pos Effect',
          'Symbol',
          'Exp',
          'Strike',
          'Type',
          'Price',
        ],
        ['11/20/26 09:35:12', 'FUTURE', 'BUY', '+1', 'TO OPEN', '/ESZ6', '', '', 'FUTURE', '6000'],
        [
          '11/20/26 09:40:00',
          'SINGLE',
          'BUY',
          '+1',
          'TO OPEN',
          'SPY',
          '21 NOV 26',
          '590',
          'PUT',
          '2.00',
        ],
      ],
      { timeZone: 'America/New_York' },
    );
    expect(r.executions.map((e) => [e.assetClass, e.multiplier, e.legGroup])).toEqual([
      ['FUTURE', '1', 'tos:11/20/26 09:35:12:FUTURE'],
      ['OPTION', '100', null],
    ]);
  });
});

describe('generic importer', () => {
  it('suggests a mapping from common header names', () => {
    expect(
      suggestMapping([
        'Date/Time',
        'Ticker',
        'Action',
        'Qty',
        'Fill Price',
        'Commission',
        'Exec ID',
        'Mult',
      ]),
    ).toEqual({
      date: 'Date/Time',
      symbol: 'Ticker',
      side: 'Action',
      quantity: 'Qty',
      price: 'Fill Price',
      fees: 'Commission',
      id: 'Exec ID',
    });
    expect(suggestMapping(['Trade Date', 'Trade Time', 'Symbol'])).toMatchObject({
      date: 'Trade Date',
      time: 'Trade Time',
    });
  });

  it('infers side from a signed quantity and reads asset class and multiplier', () => {
    const importer = genericImporter({
      date: 'When',
      symbol: 'Sym',
      quantity: 'Q',
      price: 'P',
      multiplier: 'M',
      assetClass: 'Class',
    });
    const r = importer.parse(
      [
        ['When', 'Sym', 'Q', 'P', 'M', 'Class'],
        ['2026-11-20 10:00', 'esz6', '-2', '6000', '50', 'fut'],
        ['2026-11-20 10:05', 'ESZ6', '2', '5990', '50', 'Futures'],
        ['2026-11-20 10:06', 'ESZ6', '1', '5990', '50', 'bond'],
      ],
      { timeZone: 'UTC' },
    );
    expect(
      r.executions.map((e) => [e.symbol, e.side, e.quantity, e.multiplier, e.assetClass]),
    ).toEqual([
      ['ESZ6', 'SELL', '2', '50', 'FUTURE'],
      ['ESZ6', 'BUY', '2', '50', 'FUTURE'],
    ]);
    expect(r.errors[0]!.message).toMatch(/unknown asset class/);
    expect(importer.matches([])).toBe(false);
  });

  it('reports mapped columns missing from the file', () => {
    const r = genericImporter({
      date: 'Date',
      symbol: 'Symbol',
      quantity: 'Qty',
      price: 'Px',
    }).parse([['Date', 'Symbol', 'Qty']], { timeZone: 'UTC' });
    expect(r.errors[0]!.message).toMatch(/not found in the file: price/);
  });

  it('gives identical fills in one file distinct, stable keys', () => {
    const importer = genericImporter({
      date: 'D',
      symbol: 'S',
      side: 'B',
      quantity: 'Q',
      price: 'P',
    });
    const sheet = [
      ['D', 'S', 'B', 'Q', 'P'],
      ['2026-11-20 10:00', 'X', 'buy', '1', '5'],
      ['2026-11-20 10:00', 'X', 'buy', '1', '5'],
    ];
    const keys = importer.parse(sheet, { timeZone: 'UTC' }).executions.map((e) => e.externalId);
    expect(keys[0]).not.toBe(keys[1]);
    expect(keys[1]!.endsWith('#2')).toBe(true);
  });
});

describe('mapping suggestions for exchange exports', () => {
  it('recognises crypto-style headers', () => {
    expect(
      suggestMapping(['Date (UTC)', 'Pair', 'Side', 'Executed', 'Price', 'Fee', 'Trade ID']),
    ).toEqual({
      date: 'Date (UTC)',
      symbol: 'Pair',
      side: 'Side',
      quantity: 'Executed',
      price: 'Price',
      fees: 'Fee',
      id: 'Trade ID',
    });
  });
});

describe('indianFillFromApi', () => {
  const base = {
    id: 'T1',
    symbol: 'SBIN',
    side: 'BUY' as const,
    quantity: '100',
    price: '820',
    executedAt: new Date('2026-11-20T04:00:00Z'),
    exchange: 'NSE',
  };

  it('uses the dedupe key shared with tradebook files', () => {
    const fill = indianFillFromApi('zerodha', { ...base, product: 'MIS' });
    expect(fill).toMatchObject({
      externalId: 'zerodha:id:T1',
      assetClass: 'EQUITY',
      multiplier: '1',
      legGroup: null,
    });
  });

  it('CNC means delivery charges (STT on the buy), MIS intraday (none)', () => {
    const delivery = indianFillFromApi('zerodha', { ...base, product: 'CNC' });
    const intraday = indianFillFromApi('zerodha', { ...base, product: 'MIS' });
    // Delivery: STT 0.1% of ₹82,000 = ₹82 alone exceeds all intraday buy charges.
    expect(money(delivery.fees).gt('82')).toBe(true);
    expect(money(intraday.fees).lt('30')).toBe(true);
  });

  it('classifies F&O fills from the exchange and BSE fills by exchange', () => {
    const fut = indianFillFromApi('upstox', {
      ...base,
      symbol: 'NIFTY26NOVFUT',
      exchange: 'NFO',
      product: 'NRML',
    });
    expect(fut.assetClass).toBe('FUTURE');
    const bse = indianFillFromApi('upstox', { ...base, exchange: 'BSE', product: 'MIS' });
    expect(bse.symbol).toBe('SBIN');
  });

  it('rejects a zero quantity from the API', () => {
    expect(() => indianFillFromApi('zerodha', { ...base, quantity: '0', product: 'MIS' })).toThrow(
      /positive/,
    );
  });
});

describe('generic importer: totals and order status', () => {
  const sheet = [
    ['When', 'Sym', 'Type', 'Qty', 'Value', 'Status'],
    ['16-03-2026 09:06 AM', 'ASHOKA', 'BUY', '200', '22800', 'Executed'],
    ['16-03-2026 09:07 AM', 'ASHOKA', 'BUY', '50', '5700', 'Cancelled'],
    ['15-04-2026 10:47 AM', 'ASHOKA', 'SELL', '200', '27080', 'Executed'],
  ];

  it('derives price from an order total and skips orders that did not execute', () => {
    const r = genericImporter({
      date: 'When',
      symbol: 'Sym',
      side: 'Type',
      quantity: 'Qty',
      value: 'Value',
      status: 'Status',
    }).parse(sheet, { timeZone: 'Asia/Kolkata' });
    expect(r.skipped).toBe(1);
    expect(r.executions.map((e) => [e.side, e.quantity, e.price])).toEqual([
      ['BUY', '200', '114'],
      ['SELL', '200', '135.4'],
    ]);
  });

  it('requires either a price or a value column', () => {
    const r = genericImporter({ date: 'When', symbol: 'Sym', quantity: 'Qty' }).parse(sheet, {
      timeZone: 'UTC',
    });
    expect(r.errors[0]!.message).toMatch(/price or value/);
  });

  it('suggests Value as a total, never as the price', () => {
    expect(suggestMapping(sheet[0]!)).toMatchObject({ value: 'Value', status: 'Status' });
    expect(suggestMapping(sheet[0]!).price).toBeUndefined();
  });
});

describe('Indian charges: equity product inference', () => {
  const opts = { timeZone: 'Asia/Kolkata' };
  const groww = (rows: string[][]) =>
    importSheet(
      [
        [
          'Stock name',
          'Symbol',
          'ISIN',
          'Type',
          'Quantity',
          'Value',
          'Exchange',
          'Exchange Order Id',
          'Execution date and time',
          'Order status',
        ],
        ...rows.map((r, i) => [
          'X LTD',
          r[0]!,
          'INE000000000',
          r[1]!,
          r[2]!,
          r[3]!,
          'NSE',
          `o${i}`,
          r[4]!,
          'Executed',
        ]),
      ],
      { importer: 'groww' },
      opts,
    ).executions;

  it('same-day round trip = intraday; held overnight = delivery', () => {
    const [ib, is, db] = groww([
      ['ABC', 'BUY', '100', '10000', '20-11-2026 09:30 AM'],
      ['ABC', 'SELL', '100', '10100', '20-11-2026 02:30 PM'],
      ['XYZ', 'BUY', '100', '10000', '20-11-2026 09:30 AM'],
    ]);
    // Intraday buy ₹10,000: brokerage 3.00 + exch 0.30 + SEBI 0.01 + stamp 0.30 + GST 0.60.
    // Intraday sell ₹10,100: brokerage 3.03 + STT 2.53 + exch 0.30 + SEBI 0.01 + GST 0.60.
    expect([ib!.fees, is!.fees]).toEqual(['4.21', '6.47']);
    // Delivery buy: STT 10.00 + exch 0.30 + SEBI 0.01 + stamp 1.50 + GST 0.06.
    expect(db!.fees).toBe('11.87');
  });

  it('an explicit product overrides inference', () => {
    const fills = importSheet(
      [
        [
          'Stock name',
          'Symbol',
          'ISIN',
          'Type',
          'Quantity',
          'Value',
          'Exchange',
          'Exchange Order Id',
          'Execution date and time',
          'Order status',
        ],
        ['X', 'XYZ', 'I', 'BUY', '100', '10000', 'NSE', 'o1', '20-11-2026 09:30 AM', 'Executed'],
      ],
      { importer: 'groww' },
      { ...opts, equityProduct: 'INTRADAY' },
    ).executions;
    expect(fills[0]!.fees).toBe('4.21');
  });
});

describe('header rows under report titles', () => {
  const titled = [
    ['Name', 'Sample Trader', '', ''],
    ['Report for 2026', '', '', ''],
    ['Date', 'Symbol', 'Side', 'Qty', 'Price'],
    ['2026-11-20 10:00', 'ABC', 'BUY', '1', '10'],
    ['2026-11-20 11:00', 'ABC', 'SELL', '1', '11'],
  ];

  it('without a detector, the first widest row is the header', () => {
    const t = toTable(titled);
    expect(t.header).toEqual(['Date', 'Symbol', 'Side', 'Qty', 'Price']);
    expect(t.rows[0]!.line).toBe(4);
    expect(suggestMapping(t.header)).toMatchObject({
      date: 'Date',
      quantity: 'Qty',
      price: 'Price',
    });
  });

  it('a Generic mapping finds its header below title rows', () => {
    const r = genericImporter({
      date: 'Date',
      symbol: 'Symbol',
      side: 'Side',
      quantity: 'Qty',
      price: 'Price',
    }).parse(titled, { timeZone: 'UTC' });
    expect(r.errors).toEqual([]);
    expect(r.executions).toHaveLength(2);
  });

  it('the Groww export mapped through Generic gives the same fills as the Groww importer', () => {
    const groww = parseCsv(
      readFileSync(fileURLToPath(new URL('./__fixtures__/groww.csv', import.meta.url)), 'utf8'),
    );
    const opts = { timeZone: 'Asia/Kolkata' };
    const viaGeneric = genericImporter({
      date: 'Execution date and time',
      symbol: 'Symbol',
      side: 'Type',
      quantity: 'Quantity',
      value: 'Value',
      status: 'Order status',
      id: 'Exchange Order Id',
    }).parse(groww, opts);
    const viaGroww = importSheet(groww, { importer: 'groww' }, opts);
    const strip = (e: { price: string; quantity: string; side: string; symbol: string }) => [
      e.symbol,
      e.side,
      e.quantity,
      e.price,
    ];
    expect(viaGeneric.executions.map(strip)).toEqual(viaGroww.executions.map(strip));
  });
});
