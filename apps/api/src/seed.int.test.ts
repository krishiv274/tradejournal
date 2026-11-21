import { roundTripPnl } from '@tradejournal/core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { APP_URL, cookieFrom, createHarness, type Harness } from '../test/harness.js';
import { createServices } from './services.js';
import { parseApiEnv } from '@tradejournal/shared';
import { TEST_DATABASE_URL } from '../test/db-url.js';
import { DEMO_PASSWORD, seedDemo, type SeedResult } from './seed/demo.js';
import { createMemoryMailer } from './mailer.js';

const EMAIL = 'seed-check@example.test';
const NOW = new Date('2026-11-21T12:00:00Z');

let h: Harness;
let result: SeedResult;

beforeAll(async () => {
  h = await createHarness();
  const env = parseApiEnv({ NODE_ENV: 'test', DATABASE_URL: TEST_DATABASE_URL, APP_URL });
  const { auth } = createServices(env, { prisma: h.prisma, mailer: createMemoryMailer() });
  result = await seedDemo(h.prisma, auth, { now: NOW, email: EMAIL });
}, 120_000);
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

    const executions = await h.prisma.execution.count({ where: { userId: result.userId } });
    const open = await h.prisma.trade.count({ where: { userId: result.userId, isOpen: true } });
    expect(executions).toBe((result.trades - open) * 2 + open);
  });

  it('stores P&L that agrees with the core formula for every closed trade', async () => {
    const trades = await h.prisma.trade.findMany({
      where: { userId: result.userId, isOpen: false },
    });
    for (const t of trades) {
      const { gross, net } = roundTripPnl({
        side: t.side,
        quantity: t.quantity.toString(),
        entryPrice: t.avgEntry.toString(),
        exitPrice: t.avgExit!.toString(),
        multiplier: t.multiplier.toString(),
        fees: t.fees.toString(),
      });
      expect(t.grossPnl!.toString()).toBe(gross.toString());
      expect(t.netPnl!.toString()).toBe(net.toString());
    }
    const winners = trades.filter((t) => t.netPnl!.isPositive()).length;
    expect(winners / trades.length).toBeGreaterThan(0.3);
    expect(winners / trades.length).toBeLessThan(0.75);
  });

  it('is idempotent: re-seeding replaces the demo user', async () => {
    const env = parseApiEnv({ NODE_ENV: 'test', DATABASE_URL: TEST_DATABASE_URL, APP_URL });
    const { auth } = createServices(env, { prisma: h.prisma, mailer: createMemoryMailer() });
    const again = await seedDemo(h.prisma, auth, { now: NOW, email: EMAIL });
    expect(again.trades).toBe(result.trades);
    expect(await h.prisma.user.count({ where: { email: EMAIL } })).toBe(1);
    result = again;
  }, 120_000);
});
