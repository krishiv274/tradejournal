import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { money } from '@tradejournal/core';
import {
  importJobDetailSchema,
  importJobSchema,
  importPreviewSchema,
  tradeSummarySchema,
} from '@tradejournal/shared';
import writeXlsxFile from 'write-excel-file/node';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { as, createHarness, signUp, upload, type Harness, type TestUser } from '../test/harness.js';

const fixture = (name: string) =>
  readFileSync(
    fileURLToPath(
      new URL(`../../../packages/core/src/import/__fixtures__/${name}`, import.meta.url),
    ),
  );

let h: Harness;
let alice: TestUser;
let bob: TestUser;

beforeAll(async () => {
  h = await createHarness();
  alice = await signUp(h.app, 'import-alice');
  bob = await signUp(h.app, 'import-bob');
});
afterAll(async () => {
  await h.close();
});

async function account(user: TestUser, timezone = 'Asia/Kolkata', currency = 'INR') {
  const res = await as(h.app, user).post('/api/accounts', { name: 'Imports', timezone, currency });
  return res.json<{ id: string }>().id;
}

const importFile = (
  user: TestUser,
  accountId: string,
  name: string,
  extra: Record<string, string> = {},
) => upload(h.app, user, '/api/imports', { name, content: fixture(name) }, { accountId, ...extra });

describe('file import', () => {
  it('previews a file: detection, columns, sample rows and row errors, nothing saved', async () => {
    const accountId = await account(alice);
    const res = await upload(
      h.app,
      alice,
      '/api/imports/preview',
      { name: 'z.csv', content: fixture('zerodha.csv') },
      { accountId },
    );
    expect(res.statusCode).toBe(200);
    const preview = importPreviewSchema.parse(res.json());
    expect(preview).toMatchObject({
      detected: 'zerodha',
      importer: 'zerodha',
      rowCount: 7,
      parsedCount: 6,
      errorCount: 1,
    });
    expect(preview.header).toContain('trade_type');
    expect(preview.errors[0]).toMatchObject({ line: 7, message: 'invalid quantity "abc"' });
    expect(preview.errors[0]!.raw.symbol).toBe('INFY');
    expect(await h.prisma.execution.count({ where: { accountId } })).toBe(0);
  });

  it('previewing Generic without a mapping returns the headers and a suggested mapping', async () => {
    const accountId = await account(alice, 'UTC', 'USD');
    const res = await upload(
      h.app,
      alice,
      '/api/imports/preview',
      { name: 'g.csv', content: fixture('generic.csv') },
      { accountId, importer: 'generic' },
    );
    expect(res.statusCode).toBe(200);
    const preview = importPreviewSchema.parse(res.json());
    expect(preview).toMatchObject({ importer: 'generic', parsedCount: 0 });
    expect(preview.suggestedMapping).toMatchObject({ symbol: 'Pair', quantity: 'Executed' });
  });

  it('imports, reports bad rows without failing, and builds trades', async () => {
    const accountId = await account(alice);
    const res = await importFile(alice, accountId, 'zerodha.csv');
    expect(res.statusCode).toBe(202);
    const job = importJobSchema.parse(res.json());
    expect(job).toMatchObject({
      status: 'SUCCEEDED',
      source: 'zerodha',
      fileName: 'zerodha.csv',
      rowCount: 7,
      importedCount: 6,
      duplicateCount: 0,
      errorCount: 1,
    });
    const detail = importJobDetailSchema.parse(
      (await as(h.app, alice).get(`/api/imports/${job.id}`)).json(),
    );
    expect(detail.errors).toEqual([
      expect.objectContaining({ line: 7, message: 'invalid quantity "abc"' }),
    ]);
    const trades = await h.prisma.trade.findMany({
      where: { accountId },
      orderBy: { openedAt: 'asc' },
    });
    expect(trades.map((t) => [t.symbol, t.isOpen])).toEqual([
      ['RELIANCE', false],
      ['NIFTY26NOVFUT', false],
      ['NIFTY26NOV24500CE', true],
      ['TCS', true],
    ]);
    // RELIANCE round trip: gross 247.50 minus estimated charges 10.30 + 15.85.
    expect(trades[0]!.netPnl!.toString()).toBe('221.35');
  });

  it('Groww order history: dashboard gross P&L equals Σ sell value − Σ buy value', async () => {
    // A fresh user: the summary spans all of a user's accounts.
    const carol = await signUp(h.app, 'import-groww');
    const accountId = await account(carol);
    const job = importJobSchema.parse((await importFile(carol, accountId, 'groww.csv')).json());
    expect(job).toMatchObject({
      source: 'groww',
      importedCount: 7,
      skippedCount: 1,
      errorCount: 1,
    });

    const summary = tradeSummarySchema.parse(
      (await as(h.app, carol).get('/api/trades/summary')).json(),
    );
    const inr = summary.byCurrency.find((c) => c.currency === 'INR')!;
    // ASHOKA 27080 − 22800 + KNRCON 67210 − 65230 + IRFC 2070 − 524.02 − 1417.40
    expect(money(inr.grossPnl).toFixed(2)).toBe('6388.58');
    expect(money(inr.grossPnl).minus(inr.fees).toFixed(2)).toBe(money(inr.netPnl).toFixed(2));
    // Delivery (held) and intraday (same-day KNRCON) charges are both in there.
    expect(money(inr.fees).gt('100')).toBe(true);
  });

  it('re-importing the same file creates zero duplicates (Phase 3 AC)', async () => {
    const accountId = await account(alice);
    await importFile(alice, accountId, 'zerodha.csv');
    const before = {
      executions: await h.prisma.execution.count({ where: { accountId } }),
      trades: await h.prisma.trade.count({ where: { accountId } }),
    };
    const again = importJobSchema.parse((await importFile(alice, accountId, 'zerodha.csv')).json());
    expect(again).toMatchObject({ status: 'SUCCEEDED', importedCount: 0, duplicateCount: 6 });
    expect(await h.prisma.execution.count({ where: { accountId } })).toBe(before.executions);
    expect(await h.prisma.trade.count({ where: { accountId } })).toBe(before.trades);
  });

  it('dedupes files without broker ids too (generated keys are stable)', async () => {
    const accountId = await account(alice);
    const first = importJobSchema.parse((await importFile(alice, accountId, 'dhan.csv')).json());
    const second = importJobSchema.parse((await importFile(alice, accountId, 'dhan.csv')).json());
    expect([first.importedCount, second.importedCount, second.duplicateCount]).toEqual([2, 0, 2]);
  });

  it('imports with a generic column mapping', async () => {
    const accountId = await account(alice, 'UTC', 'USD');
    const mapping = JSON.stringify({
      date: 'Date (UTC)',
      symbol: 'Pair',
      side: 'Side',
      quantity: 'Executed',
      price: 'Price',
      fees: 'Fee',
      id: 'Trade ID',
    });
    const job = importJobSchema.parse(
      (await importFile(alice, accountId, 'generic.csv', { importer: 'generic', mapping })).json(),
    );
    expect(job).toMatchObject({ source: 'generic', importedCount: 5, errorCount: 1 });
    const missing = await importFile(alice, accountId, 'generic.csv', { importer: 'generic' });
    expect(missing.statusCode).toBe(400);
  });

  it('reads Excel (.xlsx) files with exact numbers and wall-clock dates', async () => {
    const accountId = await account(alice, 'America/Chicago', 'USD');
    const header = ['Fill ID', 'Timestamp', 'B/S', 'Contract', 'Quantity', 'Price', 'Commission'];
    const rows = [
      ['x1', new Date(Date.UTC(2026, 10, 20, 8, 31, 2)), 'Buy', 'NQZ6', 1, 21245.25, 1.29],
      ['x2', '11/20/2026 08:47:55', 'Sell', 'NQZ6', 1, 21231, 1.29],
    ];
    const sheet = [header, ...rows].map((r) =>
      r.map((v) =>
        v instanceof Date
          ? { value: v, type: Date, format: 'mm/dd/yyyy hh:mm:ss' }
          : { value: v as string | number },
      ),
    );
    const xlsx = await writeXlsxFile(sheet as never).toBuffer();
    const res = await upload(
      h.app,
      alice,
      '/api/imports',
      { name: 'fills.xlsx', content: xlsx },
      { accountId },
    );
    expect(importJobSchema.parse(res.json())).toMatchObject({
      source: 'tradovate',
      importedCount: 2,
      errorCount: 0,
    });
    const trade = await h.prisma.trade.findFirstOrThrow({ where: { accountId } });
    // (21231 − 21245.25) × 20 − 2.58
    expect(trade.netPnl!.toString()).toBe('-287.58');
    expect(trade.openedAt.toISOString()).toBe('2026-11-20T14:31:02.000Z');
  });

  it('fails the job (not the server) for unreadable files and unknown formats', async () => {
    const accountId = await account(alice);
    const binary = Buffer.from([0x00, 0x01, 0x02, 0x03, 0x04, 0x05]);
    const bad = importJobSchema.parse(
      (
        await upload(
          h.app,
          alice,
          '/api/imports',
          { name: 'x.bin', content: binary },
          { accountId },
        )
      ).json(),
    );
    expect(bad).toMatchObject({ status: 'FAILED', error: 'This is not a CSV or Excel file.' });

    const unknown = importJobSchema.parse(
      (
        await upload(
          h.app,
          alice,
          '/api/imports',
          { name: 'x.csv', content: 'foo,bar\n1,2\n' },
          { accountId },
        )
      ).json(),
    );
    expect(unknown.status).toBe('FAILED');
    expect(unknown.error).toMatch(/Could not recognise this file/);
  });

  it('rejects oversized files and requests without a file', async () => {
    const accountId = await account(alice);
    const big = await upload(
      h.app,
      alice,
      '/api/imports',
      { name: 'big.csv', content: 'a'.repeat(300_000) },
      { accountId },
    );
    expect(big.statusCode).toBe(413);
    const none = await as(h.app, alice).post('/api/imports', { accountId });
    expect(none.statusCode).toBe(415);
  });

  it('undo removes exactly the executions an import added and rebuilds trades', async () => {
    const accountId = await account(alice);
    const job = importJobSchema.parse((await importFile(alice, accountId, 'zerodha.csv')).json());
    expect(await h.prisma.trade.count({ where: { accountId } })).toBe(4);
    const res = await as(h.app, alice).del(`/api/imports/${job.id}`);
    expect(res.statusCode).toBe(204);
    expect(await h.prisma.execution.count({ where: { accountId } })).toBe(0);
    expect(await h.prisma.trade.count({ where: { accountId } })).toBe(0);
  });

  it('lists the importers including Generic CSV', async () => {
    const list = (await as(h.app, alice).get('/api/imports/importers')).json<{ id: string }[]>();
    expect(list.map((i) => i.id)).toEqual(
      expect.arrayContaining(['zerodha', 'mt5', 'ibkr', 'generic']),
    );
  });
});

describe('import isolation', () => {
  it("cannot import into, read or undo another user's imports", async () => {
    const accountId = await account(alice);
    const job = importJobSchema.parse((await importFile(alice, accountId, 'dhan.csv')).json());

    expect((await importFile(bob, accountId, 'dhan.csv')).statusCode).toBe(404);
    expect((await as(h.app, bob).get(`/api/imports/${job.id}`)).statusCode).toBe(404);
    expect((await as(h.app, bob).del(`/api/imports/${job.id}`)).statusCode).toBe(404);
    const bobJobs = (await as(h.app, bob).get('/api/imports')).json<{ id: string }[]>();
    expect(bobJobs.map((j) => j.id)).not.toContain(job.id);
  });
});
