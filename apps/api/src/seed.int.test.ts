import { buildTrades, cashFlowPnl, sumMoney, money } from '@tradejournal/core';
import { parseApiEnv } from '@tradejournal/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { TEST_DATABASE_URL } from '../test/db-url.js';
import { APP_URL, cookieFrom, createHarness, type Harness } from '../test/harness.js';
import { createMemoryMailer } from './mailer.js';
import { DEMO_PASSWORD, seedDemo, type SeedResult } from './seed/demo.js';
import { createServices } from './services.js';

const EMAIL = 'seed-check@example.test';
const NOW = new Date('2026-11-21T12:00:00Z');

let h: Harness;
let result: SeedResult;

function seed() {
  const env = parseApiEnv({ NODE_ENV: 'test', DATABASE_URL: TEST_DATABASE_URL, APP_URL });
  const { auth } = createServices(env, { prisma: h.prisma, mailer: createMemoryMailer() });
  return seedDemo(h.prisma, auth, { now: NOW, email: EMAIL });
}

beforeAll(async () => {
  h = await createHarness();
  result = await seed();
}, 180_000);
afterAll(async () => {
  await h.close();
});

describe('seedDemo', () => {
  it('creates a demo user who can log in', async () => {
    const res = await h.app.inject({
      method: 'POST',
      url: '/api/auth/sign-in/email',
      headers: { origin: APP_URL },
      payload: { email: EMAIL, password: DEMO_PASSWORD },
    });
    expect(res.statusCode).toBe(200);
    const me = await h.app.inject({
      method: 'GET',
      url: '/api/me',
      headers: { cookie: cookieFrom(res) },
    });
    expect(me.json()).toMatchObject({ currency: 'INR', timezone: 'Asia/Kolkata' });
  });

  it('creates live, prop and an archived demo account with realistic trades', async () => {
    const accounts = await h.prisma.account.findMany({
      where: { userId: result.userId },
      include: { _count: { select: { trades: true } } },
    });
    expect(accounts.map((a) => a.type).sort()).toEqual(['DEMO', 'LIVE', 'LIVE', 'PROP']);
    expect(accounts.filter((a) => a.archivedAt)).toHaveLength(1);
    expect(accounts.every((a) => a._count.trades > 0)).toBe(true);
    expect(result.trades).toBeGreaterThan(150);
    expect(result.executions).toBeGreaterThan(result.trades * 2);
  });

  it('exercises scale-ins, partial exits, flips, multi-leg spreads and open positions', async () => {
    const trades = await h.prisma.trade.findMany({
      where: { userId: result.userId },
      include: { fills: true },
    });
    const count = (role: 'ENTRY' | 'EXIT') => (t: (typeof trades)[number]) =>
      t.fills.filter((f) => f.role === role).length;
    expect(trades.some((t) => count('ENTRY')(t) >= 2)).toBe(true);
    expect(trades.some((t) => count('EXIT')(t) >= 2)).toBe(true);
    expect(trades.filter((t) => t.isOpen)).toHaveLength(2);

    const fillsPerExecution = new Map<string, number>();
    for (const f of trades.flatMap((t) => t.fills)) {
      fillsPerExecution.set(f.executionId, (fillsPerExecution.get(f.executionId) ?? 0) + 1);
    }
    expect([...fillsPerExecution.values()].some((n) => n === 2)).toBe(true); // a flip

    const legGroups = new Set(trades.flatMap((t) => (t.legGroup ? [t.legGroup] : [])));
    expect(legGroups.size).toBe(3);
  });

  it('stored trades are exactly what the engine builds from stored executions', async () => {
    const accounts = await h.prisma.account.findMany({ where: { userId: result.userId } });
    for (const account of accounts) {
      const executions = await h.prisma.execution.findMany({ where: { accountId: account.id } });
      const inputs = executions.map((e) => ({
        id: e.id,
        symbol: e.symbol,
        side: e.side,
        quantity: e.quantity.toString(),
        price: e.price.toString(),
        fees: e.fees.toString(),
        executedAt: e.executedAt,
        multiplier: e.multiplier.toString(),
      }));
      const built = buildTrades(inputs, { method: account.pnlMethod });
      const stored = await h.prisma.trade.findMany({ where: { accountId: account.id } });
      const byFirst = new Map(stored.map((t) => [t.firstExecutionId, t]));
      expect(stored).toHaveLength(built.length);
      for (const b of built) {
        expect(byFirst.get(b.firstExecutionId)!.netPnl!.toString()).toBe(b.netPnl.toString());
      }
      // A flat book: Σ trade net P&L equals the cash flow of its executions.
      if (built.every((t) => !t.isOpen)) {
        const total = sumMoney(stored.map((t) => money(t.netPnl!.toString())));
        expect(total.eq(cashFlowPnl(inputs))).toBe(true);
      }
    }
  });

  it('is idempotent: re-seeding replaces the demo user', async () => {
    const again = await seed();
    expect(again.trades).toBe(result.trades);
    expect(again.executions).toBe(result.executions);
    expect(await h.prisma.user.count({ where: { email: EMAIL } })).toBe(1);
    result = again;
  }, 180_000);
});
