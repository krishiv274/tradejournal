import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { buildTrades } from '../aggregate.js';
import { parseCsv } from './csv.js';
import { importSheet, type ImportRequest } from './index.js';
import type { ImportOptions, ImportResult } from './importer.js';

/**
 * Golden files (Phase 3 AC): each fixture is a representative broker export with
 * valid rows, rows that must be skipped and at least one malformed row. The
 * normalised result is compared with an approved file in __golden__/; any change
 * to importer behaviour shows up as a reviewable diff.
 * Update after reviewing a deliberate change: pnpm vitest run -u src/import/golden.test.ts
 */
const fixture = (name: string) =>
  readFileSync(fileURLToPath(new URL(`./__fixtures__/${name}`, import.meta.url)), 'utf8');

function snapshot(result: ImportResult): string {
  const serial = {
    importer: result.importer,
    rowCount: result.rowCount,
    skipped: result.skipped,
    executions: result.executions.map((e) => ({ ...e, executedAt: e.executedAt.toISOString() })),
    errors: result.errors.map((e) => ({ line: e.line, message: e.message })),
  };
  return `${JSON.stringify(serial, null, 2)}\n`;
}

interface Case {
  file: string;
  expect: string;
  opts: ImportOptions;
  request?: ImportRequest;
  executions: number;
  errors: number;
  skipped?: number;
}

const CASES: Case[] = [
  {
    file: 'zerodha.csv',
    expect: 'zerodha',
    opts: { timeZone: 'Asia/Kolkata' },
    executions: 6,
    errors: 1,
  },
  {
    file: 'upstox.csv',
    expect: 'upstox',
    opts: { timeZone: 'Asia/Kolkata' },
    executions: 4,
    errors: 1,
  },
  {
    file: 'angelone.csv',
    expect: 'angelone',
    opts: { timeZone: 'Asia/Kolkata' },
    executions: 4,
    errors: 1,
  },
  // Groww has no price column: price = Value ÷ Quantity; cancelled orders are skipped.
  {
    file: 'groww.csv',
    expect: 'groww',
    opts: { timeZone: 'Asia/Kolkata' },
    executions: 7,
    errors: 1,
    skipped: 1,
  },
  {
    file: 'dhan.csv',
    expect: 'dhan',
    opts: { timeZone: 'Asia/Kolkata' },
    executions: 2,
    errors: 1,
    skipped: 1,
  },
  // MT servers usually run on UTC+2/+3 (Athens time with DST).
  {
    file: 'mt5.csv',
    expect: 'mt5',
    opts: { timeZone: 'Europe/Athens' },
    executions: 4,
    errors: 1,
    skipped: 1,
  },
  {
    file: 'mt4.csv',
    expect: 'mt4',
    opts: { timeZone: 'Europe/Athens', accountCurrency: 'USD' },
    executions: 5,
    errors: 1,
    skipped: 2,
  },
  {
    file: 'ninjatrader.csv',
    expect: 'ninjatrader',
    opts: { timeZone: 'America/New_York' },
    executions: 6,
    errors: 1,
  },
  {
    file: 'tradovate.csv',
    expect: 'tradovate',
    opts: { timeZone: 'America/Chicago' },
    executions: 4,
    errors: 1,
  },
  {
    file: 'ibkr.csv',
    expect: 'ibkr',
    opts: { timeZone: 'America/New_York' },
    executions: 5,
    errors: 1,
  },
  {
    file: 'thinkorswim.csv',
    expect: 'thinkorswim',
    opts: { timeZone: 'America/New_York' },
    executions: 4,
    errors: 1,
  },
  {
    file: 'generic.csv',
    expect: 'generic',
    opts: { timeZone: 'UTC' },
    request: {
      importer: 'generic',
      mapping: {
        date: 'Date (UTC)',
        symbol: 'Pair',
        side: 'Side',
        quantity: 'Executed',
        price: 'Price',
        fees: 'Fee',
        id: 'Trade ID',
      },
    },
    executions: 5,
    errors: 1,
  },
];

describe('importer golden files', () => {
  it.each(CASES)('$file → $expect', async (c) => {
    const sheet = parseCsv(fixture(c.file));
    const result = importSheet(sheet, c.request ?? { importer: 'auto' }, c.opts);
    expect(result.importer).toBe(c.expect);
    expect(result.executions).toHaveLength(c.executions);
    expect(result.errors).toHaveLength(c.errors);
    expect(result.skipped).toBe(c.skipped ?? 0);
    // Every error names its line; none abort the file.
    expect(result.errors.every((e) => e.line > 0 && e.message.length > 0)).toBe(true);
    // Imported fills always aggregate cleanly into trades.
    expect(() =>
      buildTrades(
        result.executions.map((e) => ({ ...e, id: e.externalId })),
        { method: 'FIFO' },
      ),
    ).not.toThrow();
    await expect(snapshot(result)).toMatchFileSnapshot(`./__golden__/${c.expect}.json`);
  });

  it.each(CASES)('$file: re-parsing yields identical dedupe keys', (c) => {
    const parse = () =>
      importSheet(
        parseCsv(fixture(c.file)),
        c.request ?? { importer: 'auto' },
        c.opts,
      ).executions.map((e) => e.externalId);
    const keys = parse();
    expect(parse()).toEqual(keys);
    expect(new Set(keys).size).toBe(keys.length);
  });
});
