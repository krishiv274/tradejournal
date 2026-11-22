import {
  buildDashboard,
  edgeScore,
  money,
  summarize,
  type DashboardTrade,
} from '@tradejournal/core';
import {
  accountSchema,
  DEFAULT_LAYOUT,
  dashboardOptionsSchema,
  dashboardSchema,
  templateSchema,
  type DashboardDto,
} from '@tradejournal/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { z } from 'zod';
import { as, createHarness, signUp, type Harness, type TestUser } from '../test/harness.js';

let h: Harness;
beforeAll(async () => {
  h = await createHarness();
});
afterAll(async () => {
  await h.close();
});

async function createAccount(user: TestUser, body: object) {
  const res = await as(h.app, user).post('/api/accounts', body);
  expect(res.statusCode, res.body).toBe(201);
  return accountSchema.parse(res.json());
}

/** The METRICS worked-example book: closes 2026-11-0{day} {hour}:00 UTC, 30 min holds. */
const BOOK: readonly Row[] = [
  { net: '100', day: 2, hour: 10, r: '1', mae: '-20', mfe: '150' },
  { net: '200', day: 2, hour: 11, r: '2', mae: '-10', mfe: '250' },
  { net: '-50', day: 3, hour: 10, r: '-0.5' },
  { net: '-150', day: 3, hour: 11, r: '-1.5' },
  { net: '0', day: 4, hour: 10 },
  { net: '60', day: 4, hour: 11 },
  { net: '150', day: 5, hour: 10 },
  { net: '-30', day: 5, hour: 11 },
];

interface Row {
  net: string;
  day: number;
  hour: number;
  r?: string;
  mae?: string;
  mfe?: string;
}

async function insertTrade(
  user: TestUser,
  accountId: string,
  row: Row,
  extra: { symbol?: string; side?: 'LONG' | 'SHORT'; tagId?: string; strategyId?: string } = {},
) {
  const closedAt = new Date(Date.UTC(2026, 10, row.day, row.hour));
  return h.prisma.trade.create({
    data: {
      userId: user.id,
      accountId,
      symbol: extra.symbol ?? 'INFY',
      side: extra.side ?? 'LONG',
      openedAt: new Date(closedAt.getTime() - 30 * 60_000),
      closedAt,
      quantity: '10',
      avgEntry: '100',
      avgExit: '110',
      fees: '2',
      grossPnl: money(row.net).plus(2).toString(),
      netPnl: row.net,
      rMultiple: row.r ?? null,
      mae: row.mae ?? null,
      mfe: row.mfe ?? null,
      strategyId: extra.strategyId ?? null,
      ...(extra.tagId ? { tags: { create: [{ tagId: extra.tagId }] } } : {}),
    },
  });
}

async function dashboard(user: TestUser, query = ''): Promise<DashboardDto> {
  const res = await as(h.app, user).get(`/api/dashboard${query ? `?${query}` : ''}`);
  expect(res.statusCode, res.body).toBe(200);
  return dashboardSchema.parse(res.json());
}

describe('GET /api/dashboard', () => {
  let user: TestUser;
  let a: string;
  let b: string;
  let tagId: string;
  let strategyId: string;

  beforeAll(async () => {
    user = await signUp(h.app, 'dash');
    await as(h.app, user).patch('/api/me', { currency: 'INR', timezone: 'UTC' });
    a = (await createAccount(user, { name: 'A', currency: 'INR', timezone: 'UTC' })).id;
    b = (await createAccount(user, { name: 'B', currency: 'INR', timezone: 'UTC' })).id;
    tagId = (await h.prisma.tag.create({ data: { userId: user.id, name: 'A+ setup' } })).id;
    strategyId = (await h.prisma.strategy.create({ data: { userId: user.id, name: 'ORB' } })).id;
    for (const [i, row] of BOOK.entries()) {
      await insertTrade(user, i < 4 ? a : b, row, {
        symbol: i < 4 ? 'INFY' : 'TCS',
        ...(i === 0 ? { tagId, strategyId } : {}),
        ...(i === 2 ? { side: 'SHORT' as const } : {}),
      });
    }
  });

  it('widget values equal core outputs on the worked example', async () => {
    const d = await dashboard(user);
    const core = BOOK.map((r): DashboardTrade => ({
      id: '',
      accountId: '',
      symbol: '',
      side: 'LONG',
      assetClass: 'EQUITY',
      currency: 'INR',
      strategyId: null,
      tagIds: [],
      entryPrice: money('100'),
      exitPrice: money('110'),
      netPnl: money(r.net),
      fees: money('2'),
      grossPnl: money(r.net).plus(2),
      quantity: money('10'),
      closedAt: new Date(Date.UTC(2026, 10, r.day, r.hour)),
      openedAt: new Date(Date.UTC(2026, 10, r.day, r.hour) - 30 * 60_000),
      rMultiple: r.r ? money(r.r) : null,
      mae: r.mae ? money(r.mae) : null,
      mfe: r.mfe ? money(r.mfe) : null,
    }));
    const expected = buildDashboard(core, { filters: {}, timeZone: 'UTC', unit: 'currency' });
    const summary = summarize(core, { timeZone: 'UTC' });

    expect(d.currency).toBe('INR');
    expect(d.tradeCount).toBe(8);
    for (const [key, value] of Object.entries(expected.kpis)) {
      expect(d.kpis[key as keyof typeof d.kpis], key).toBe(value?.toString() ?? null);
    }
    // Hand-computed numbers from docs/METRICS.md.
    expect(d.kpis.netPnl).toBe('280');
    expect(d.kpis.edgeScore).toBe('70.4');
    expect(d.kpis.dayWinRate).toBe('0.75');
    expect(d.edge.score).toBe(edgeScore(summary).score.toString());
    expect(d.equity.map((p) => p.equity)).toEqual(expected.equity.map((p) => p.equity.toString()));
    expect(d.equity.map((p) => p.drawdown)).toEqual([
      '0',
      '0',
      '50',
      '200',
      '200',
      '140',
      '0',
      '30',
    ]);
    expect(d.daily.map((x) => [x.date, x.pnl, x.cumulative])).toEqual([
      ['2026-11-02', '300', '300'],
      ['2026-11-03', '-200', '100'],
      ['2026-11-04', '60', '160'],
      ['2026-11-05', '120', '280'],
    ]);
    expect(d.calendar.map((x) => x.r)).toEqual(['3', '-2', null, null]);
    expect(d.distributions.width).toBe('50');
    expect(d.winLoss).toMatchObject({ winners: 4, losers: 3, breakeven: 1, grossProfit: '510' });
    expect(d.recent).toHaveLength(8);
    expect(d.recent[0]!.netPnl).toBe('-30');
  });

  it('filters: account, symbol, side, tag, strategy, result, dates', async () => {
    expect((await dashboard(user, `accountIds=${b}`)).kpis.netPnl).toBe('180');
    expect((await dashboard(user, 'symbols=infy')).kpis.netPnl).toBe('100');
    expect((await dashboard(user, 'side=SHORT')).kpis.netPnl).toBe('-50');
    expect((await dashboard(user, `tagIds=${tagId}`)).tradeCount).toBe(1);
    expect((await dashboard(user, `strategyIds=${strategyId}`)).kpis.netPnl).toBe('100');
    expect((await dashboard(user, 'strategyIds=none')).tradeCount).toBe(7);
    expect((await dashboard(user, 'results=loss')).kpis.netPnl).toBe('-230');
    const range = await dashboard(user, 'from=2026-11-03&to=2026-11-04');
    expect(range.kpis.netPnl).toBe('-140');
    expect(range.tradeCount).toBe(4);
  });

  it('units: R over the trades that have one', async () => {
    const d = await dashboard(user, 'unit=r');
    expect(d.unit).toBe('r');
    expect(d.excludedFromUnit).toBe(4);
    expect(d.kpis.netPnl).toBe('1');
    expect(d.kpis.winRate).toBe((await dashboard(user)).kpis.winRate);
  });

  it('rejects bad queries', async () => {
    expect((await as(h.app, user).get('/api/dashboard?unit=miles')).statusCode).toBe(400);
    expect(
      (await as(h.app, user).get('/api/dashboard?from=2026-12-01&to=2026-11-01')).statusCode,
    ).toBe(400);
  });

  it('never mixes currencies and excludes archived accounts', async () => {
    const usd = await createAccount(user, { name: 'US', currency: 'USD', timezone: 'UTC' });
    await insertTrade(user, usd.id, { net: '999', day: 6, hour: 10 });
    const inr = await dashboard(user);
    expect(inr.currencies).toEqual(['INR', 'USD']);
    expect(inr.kpis.netPnl).toBe('280');
    expect(inr.otherCurrencyTrades).toBe(1);
    const d = await dashboard(user, 'currency=USD');
    expect(d.currency).toBe('USD');
    expect(d.kpis.netPnl).toBe('999');
    // Only a USD account selected → USD even though the user's currency is INR.
    expect((await dashboard(user, `accountIds=${usd.id}`)).currency).toBe('USD');

    await as(h.app, user).post(`/api/accounts/${usd.id}/archive`);
    expect((await dashboard(user)).currencies).toEqual(['INR']);
  });

  it('progress tracker: followed / checked per day', async () => {
    const rule = await h.prisma.progressRule.create({ data: { userId: user.id, name: 'Journal' } });
    const rule2 = await h.prisma.progressRule.create({ data: { userId: user.id, name: 'Max 3' } });
    await h.prisma.progressCheck.createMany({
      data: [
        { userId: user.id, ruleId: rule.id, date: new Date('2026-11-02'), followed: true },
        { userId: user.id, ruleId: rule2.id, date: new Date('2026-11-02'), followed: false },
        { userId: user.id, ruleId: rule.id, date: new Date('2026-11-03'), followed: true },
      ],
    });
    const d = await dashboard(user, 'from=2026-11-01&to=2026-11-30');
    expect(d.progress.rules.map((r) => r.name)).toEqual(['Journal', 'Max 3']);
    expect(d.progress.days).toEqual([
      { date: '2026-11-02', followed: 1, total: 2 },
      { date: '2026-11-03', followed: 1, total: 1 },
    ]);
  });

  it('options list the user’s own accounts, symbols, strategies and tags', async () => {
    const res = await as(h.app, user).get('/api/dashboard/options');
    const o = dashboardOptionsSchema.parse(res.json());
    expect(o.accounts.map((x) => x.name)).toEqual(['A', 'B']);
    expect(o.symbols).toEqual(['INFY', 'TCS']);
    expect(o.strategies.map((x) => x.name)).toEqual(['ORB']);
    expect(o.tags.map((x) => x.name)).toEqual(['A+ setup']);
  });

  it('isolation: another user sees none of it', async () => {
    const other = await signUp(h.app, 'dash-other');
    const d = await dashboard(other, `accountIds=${a},${b}`);
    expect(d.tradeCount).toBe(0);
    expect(d.kpis.netPnl).toBe('0');
    const o = dashboardOptionsSchema.parse(
      (await as(h.app, other).get('/api/dashboard/options')).json(),
    );
    expect(o).toEqual({ accounts: [], symbols: [], strategies: [], tags: [] });
  });

  it('requires a session', async () => {
    expect((await h.app.inject({ method: 'GET', url: '/api/dashboard' })).statusCode).toBe(401);
  });
});

const templateList = z.array(templateSchema);

describe('dashboard templates', () => {
  it('first load creates one default template', async () => {
    const user = await signUp(h.app, 'tpl');
    const [r1, r2] = await Promise.all([
      as(h.app, user).get('/api/dashboard/templates'),
      as(h.app, user).get('/api/dashboard/templates'),
    ]);
    expect(templateList.parse(r1.json())).toHaveLength(1);
    expect(templateList.parse(r2.json())).toHaveLength(1);
    const [t] = templateList.parse(r1.json());
    expect(t).toMatchObject({ name: 'Default', isDefault: true, layout: DEFAULT_LAYOUT });
  });

  it('persists layouts, switches the default and keeps at least one', async () => {
    const user = await signUp(h.app, 'tpl-crud');
    const api = as(h.app, user);
    const [base] = templateList.parse((await api.get('/api/dashboard/templates')).json());

    const layout = {
      version: 1,
      kpis: ['netPnl', 'edgeScore'],
      widgets: [{ id: 'cal', type: 'calendar-advanced', w: 12, h: 2 }],
    };
    const created = await api.post('/api/dashboard/templates', {
      name: 'Swing',
      layout,
      isDefault: true,
    });
    expect(created.statusCode, created.body).toBe(201);
    const swing = templateSchema.parse(created.json());

    let list = templateList.parse((await api.get('/api/dashboard/templates')).json());
    expect(list.map((t) => [t.name, t.isDefault])).toEqual([
      ['Default', false],
      ['Swing', true],
    ]);
    expect(list[1]!.layout).toEqual(layout);

    const moved = {
      ...layout,
      widgets: [...layout.widgets, { id: 'eq', type: 'equity-curve', w: 6, h: 1 }],
    };
    const patched = await api.patch(`/api/dashboard/templates/${swing.id}`, {
      layout: moved,
      name: 'Swing v2',
    });
    expect(patched.statusCode, patched.body).toBe(200);
    expect(templateSchema.parse(patched.json()).layout.widgets).toHaveLength(2);

    expect(
      (await api.patch(`/api/dashboard/templates/${base!.id}`, { isDefault: true })).statusCode,
    ).toBe(200);
    list = templateList.parse((await api.get('/api/dashboard/templates')).json());
    expect(list.filter((t) => t.isDefault).map((t) => t.name)).toEqual(['Default']);

    // Deleting the default hands it to the oldest remaining template.
    expect((await api.del(`/api/dashboard/templates/${base!.id}`)).statusCode).toBe(204);
    list = templateList.parse((await api.get('/api/dashboard/templates')).json());
    expect(list).toEqual([expect.objectContaining({ name: 'Swing v2', isDefault: true })]);
    expect((await api.del(`/api/dashboard/templates/${swing.id}`)).statusCode).toBe(400);
  });

  it('rejects invalid layouts', async () => {
    const user = await signUp(h.app, 'tpl-bad');
    const api = as(h.app, user);
    const six = {
      ...DEFAULT_LAYOUT,
      kpis: ['netPnl', 'winRate', 'fees', 'avgR', 'totalR', 'volume'],
    };
    const res = await api.post('/api/dashboard/templates', { name: 'Too many', layout: six });
    expect(res.statusCode).toBe(400);
    expect(res.json<{ issues: { path: string }[] }>().issues[0]!.path).toBe('layout.kpis');
    expect((await api.post('/api/dashboard/templates', { name: '' })).statusCode).toBe(400);
  });

  it('isolation: cannot read, edit or delete another user’s template', async () => {
    const owner = await signUp(h.app, 'tpl-owner');
    const [t] = templateList.parse((await as(h.app, owner).get('/api/dashboard/templates')).json());
    const intruder = await signUp(h.app, 'tpl-intruder');
    const api = as(h.app, intruder);
    expect(
      (await api.patch(`/api/dashboard/templates/${t!.id}`, { name: 'mine' })).statusCode,
    ).toBe(404);
    expect((await api.del(`/api/dashboard/templates/${t!.id}`)).statusCode).toBe(404);
    const mine = templateList.parse((await api.get('/api/dashboard/templates')).json());
    expect(mine.map((x) => x.id)).not.toContain(t!.id);
  });
});
