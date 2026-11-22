import { describe, expect, it } from 'vitest';
import {
  buildDashboard,
  calendarDays,
  DEFAULT_KPIS,
  filterTrades,
  inUnit,
  KPI_CATALOG,
  KPI_KEYS,
  kpiValues,
  MAX_KPIS,
  monthGrid,
  NO_STRATEGY,
  niceBinWidth,
  tickSizeFor,
  tradeResult,
  tradeValue,
  type DashboardTrade,
} from './dashboard/index.js';
import { edgeScore } from './edge-score.js';
import { summarize } from './metrics.js';
import { money } from './money.js';

/** Trade closing on 2026-11-0{day} at {hour}:00 UTC, held 30 minutes (METRICS worked example). */
function trade(
  id: string,
  net: string,
  day: number,
  hour: number,
  extra: Partial<DashboardTrade> = {},
): DashboardTrade {
  const closedAt = new Date(Date.UTC(2026, 10, day, hour));
  return {
    id,
    accountId: 'A',
    symbol: 'INFY',
    side: 'LONG',
    assetClass: 'EQUITY',
    currency: 'INR',
    strategyId: null,
    tagIds: [],
    entryPrice: money('100'),
    exitPrice: money('110'),
    netPnl: money(net),
    fees: money('2'),
    openedAt: new Date(closedAt.getTime() - 30 * 60_000),
    closedAt,
    quantity: money('10'),
    ...extra,
  };
}

// The 8-trade book from METRICS › Summary statistics; the last four are on account B.
const BOOK: DashboardTrade[] = [
  trade('t1', '100', 2, 10, { rMultiple: money('1'), strategyId: 'orb', tagIds: ['a-plus'] }),
  trade('t2', '200', 2, 11, { rMultiple: money('2'), strategyId: 'orb' }),
  trade('t3', '-50', 3, 10, { rMultiple: money('-0.5'), side: 'SHORT', tagIds: ['fomo'] }),
  trade('t4', '-150', 3, 11, { rMultiple: money('-1.5'), tagIds: ['fomo', 'a-plus'] }),
  trade('t5', '0', 4, 10, { accountId: 'B', symbol: 'TCS' }),
  trade('t6', '60', 4, 11, { accountId: 'B', symbol: 'TCS' }),
  trade('t7', '150', 5, 10, { accountId: 'B', symbol: 'tcs', side: 'SHORT' }),
  trade('t8', '-30', 5, 11, { accountId: 'B', symbol: 'TCS' }),
];

const ids = (list: DashboardTrade[]) => list.map((t) => t.id);

describe('dashboard filters (METRICS worked example)', () => {
  it('no filters keeps every trade', () => {
    expect(filterTrades(BOOK, {}, 'UTC')).toHaveLength(8);
    expect(filterTrades(BOOK, { accountIds: [], tagIds: [] }, 'UTC')).toHaveLength(8);
  });

  it('account B keeps the last four trades: net 180', () => {
    const b = filterTrades(BOOK, { accountIds: ['B'] }, 'UTC');
    expect(ids(b)).toEqual(['t5', 't6', 't7', 't8']);
    expect(summarize(b, { timeZone: 'UTC' }).netPnl.toString()).toBe('180');
  });

  it('dates are inclusive local close dates', () => {
    expect(ids(filterTrades(BOOK, { from: '2026-11-03', to: '2026-11-04' }, 'UTC'))).toEqual([
      't3',
      't4',
      't5',
      't6',
    ]);
    // 2026-11-02 11:00 UTC is 2026-11-02 06:00 in New York; Kolkata pushes nothing over.
    expect(filterTrades(BOOK, { to: '2026-11-02' }, 'America/New_York')).toHaveLength(2);
  });

  it('symbol (case-insensitive), side, strategy, tag and result', () => {
    expect(ids(filterTrades(BOOK, { symbols: ['tcs'] }, 'UTC'))).toEqual(['t5', 't6', 't7', 't8']);
    expect(ids(filterTrades(BOOK, { side: 'SHORT' }, 'UTC'))).toEqual(['t3', 't7']);
    expect(ids(filterTrades(BOOK, { strategyIds: ['orb'] }, 'UTC'))).toEqual(['t1', 't2']);
    expect(filterTrades(BOOK, { strategyIds: [NO_STRATEGY] }, 'UTC')).toHaveLength(6);
    expect(ids(filterTrades(BOOK, { tagIds: ['a-plus'] }, 'UTC'))).toEqual(['t1', 't4']);
    expect(ids(filterTrades(BOOK, { results: ['breakeven'] }, 'UTC'))).toEqual(['t5']);
    expect(filterTrades(BOOK, { results: ['win', 'loss'] }, 'UTC')).toHaveLength(7);
    expect(tradeResult(BOOK[2]!)).toBe('loss');
  });
});

describe('dashboard units (METRICS worked example)', () => {
  it('R uses the stored R-multiple and drops trades without one', () => {
    const { trades, excluded } = inUnit(BOOK, 'r');
    expect(excluded).toBe(4);
    expect(trades.map((t) => t.netPnl.toString())).toEqual(['1', '2', '-0.5', '-1.5']);
  });

  it('R falls back to net ÷ initial risk', () => {
    const t = trade('x', '300', 2, 10, { initialRisk: money('200') });
    expect(tradeValue(t, 'r')?.toString()).toBe('1.5');
  });

  it('% is net over the account balance', () => {
    const t = trade('x', '100', 2, 10, { accountBalance: money('10000') });
    expect(tradeValue(t, 'percent')?.toString()).toBe('1');
    expect(tradeValue(trade('y', '100', 2, 10), 'percent')).toBeNull();
  });

  it('ES long 5000 → 5010 is 10 points, 40 ticks', () => {
    const es = trade('es', '500', 2, 10, {
      currency: 'USD',
      assetClass: 'FUTURE',
      symbol: 'ESZ6',
      entryPrice: money('5000'),
      exitPrice: money('5010'),
    });
    expect(tradeValue(es, 'points')?.toString()).toBe('10');
    expect(tradeValue(es, 'ticks')?.toString()).toBe('40');
    expect(tradeValue(es, 'pips')).toBeNull();
    expect(tradeValue(es, 'currency')?.toString()).toBe('500');
  });

  it('tick sizes: INR 0.05, US equity 0.01, futures roots, unknown → null', () => {
    const t = (symbol: string, assetClass: DashboardTrade['assetClass'], currency = 'USD') =>
      tickSizeFor({ symbol, assetClass, currency })?.toString() ?? null;
    expect(t('NIFTY26NOVFUT', 'FUTURE', 'INR')).toBe('0.05');
    expect(t('AAPL', 'EQUITY')).toBe('0.01');
    expect(t('AAPL 260116C200', 'OPTION')).toBe('0.01');
    expect(t('MNQH27', 'FUTURE')).toBe('0.25');
    expect(t('/CL', 'FUTURE')).toBe('0.01');
    expect(t('6EZ6', 'FUTURE')).toBe('0.00005');
    expect(t('XYZZ6', 'FUTURE')).toBeNull();
    expect(t('EURUSD', 'FOREX')).toBeNull();
    expect(t('BTCUSD', 'CRYPTO')).toBeNull();
    expect(t('US500', 'CFD')).toBeNull();
  });

  it('EURUSD 1.08420 → 1.08435 short is −1.5 pips', () => {
    const fx = trade('fx', '-15', 2, 10, {
      currency: 'USD',
      assetClass: 'FOREX',
      symbol: 'EURUSD',
      side: 'SHORT',
      entryPrice: money('1.08420'),
      exitPrice: money('1.08435'),
    });
    expect(tradeValue(fx, 'pips')?.toString()).toBe('-1.5');
  });
});

describe('dashboard KPIs (METRICS worked example)', () => {
  it('every catalog KPI maps to summarize / edgeScore output', () => {
    const summary = summarize(BOOK, { timeZone: 'UTC' });
    const edge = edgeScore(summary);
    const k = kpiValues(summary, summary, edge);
    expect(Object.keys(k).sort()).toEqual([...KPI_KEYS].sort());
    expect(k.netPnl?.toString()).toBe('280');
    expect(k.winRate?.toFixed(4)).toBe('0.5714');
    expect(k.profitFactor?.toFixed(4)).toBe('2.2174');
    expect(k.avgWinLoss?.toFixed(4)).toBe('1.6630');
    expect(k.dayWinRate?.toString()).toBe('0.75');
    expect(k.edgeScore?.toString()).toBe('70.4');
    expect(k.expectancy?.toString()).toBe('35');
    expect(k.maxDrawdown?.toString()).toBe('200');
    expect(k.maxDrawdownPercent?.toFixed(4)).toBe('0.6667');
    expect(k.avgHold?.toString()).toBe(String(30 * 60_000));
    expect(k.totalTrades?.toString()).toBe('8');
    expect(k.fees?.toString()).toBe('16');
  });

  it('empty book: ratios null, counts zero', () => {
    const summary = summarize([], { timeZone: 'UTC' });
    const k = kpiValues(summary, summary, edgeScore(summary));
    expect(k.winRate).toBeNull();
    expect(k.avgHold).toBeNull();
    expect(k.maxDrawdownPercent).toBeNull();
    expect(k.totalTrades?.toString()).toBe('0');
  });

  it('catalog is consistent with the defaults', () => {
    expect(DEFAULT_KPIS.length).toBeLessThanOrEqual(MAX_KPIS);
    for (const key of KPI_KEYS) expect(KPI_CATALOG[key].key).toBe(key);
  });
});

describe('P&L calendar (METRICS worked example)', () => {
  const days = calendarDays(BOOK, 'UTC');

  it('day buckets carry win % and R', () => {
    expect(days.map((d) => [d.date, d.pnl.toString(), d.trades])).toEqual([
      ['2026-11-02', '300', 2],
      ['2026-11-03', '-200', 2],
      ['2026-11-04', '60', 2],
      ['2026-11-05', '120', 2],
    ]);
    expect(days[0]!.r?.toString()).toBe('3');
    expect(days[2]!.winRate?.toString()).toBe('1');
    expect(days[2]!.r).toBeNull();
    expect(calendarDays([trade('z', '0', 2, 10)], 'UTC')[0]!.winRate).toBeNull();
  });

  it('November 2026, Monday start: 6 weeks, week 2 nets 280 over 4 days', () => {
    const grid = monthGrid(days, 2026, 11);
    expect(grid.weeks).toHaveLength(6);
    expect(grid.weeks[0]!.cells[0]).toMatchObject({ date: '2026-10-26', inMonth: false });
    expect(grid.weeks[0]!.cells[6]).toMatchObject({ date: '2026-11-01', day: 1, inMonth: true });
    expect(grid.weeks[1]!.pnl.toString()).toBe('280');
    expect(grid.weeks[1]!.tradingDays).toBe(4);
    expect(grid.weeks[5]!.cells[0]).toMatchObject({ date: '2026-11-30', inMonth: true });
    expect(grid.weeks[5]!.cells[6]).toMatchObject({ date: '2026-12-06', inMonth: false });
    expect(grid).toMatchObject({ trades: 8, tradingDays: 4 });
    expect(grid.pnl.toString()).toBe('280');
  });

  it('Sunday start and neighbour months carry no stats', () => {
    const grid = monthGrid(days, 2026, 11, 0);
    expect(grid.weeks[0]!.cells[0]).toMatchObject({ date: '2026-11-01', inMonth: true });
    expect(grid.weeks).toHaveLength(5);
    expect(monthGrid(days, 2026, 10).pnl.toString()).toBe('0');
    expect(monthGrid(days, 2026, 12).weeks[0]!.cells[0]!.stats).toBeNull();
  });
});

describe('buildDashboard (METRICS worked example)', () => {
  it('equals the core outputs for the 8-trade book', () => {
    const d = buildDashboard(BOOK, { filters: {}, timeZone: 'UTC', unit: 'currency' });
    const summary = summarize(BOOK, { timeZone: 'UTC' });
    expect(d.tradeCount).toBe(8);
    expect(d.summary).toEqual(summary);
    expect(d.edge).toEqual(edgeScore(summary));
    expect(d.equity.map((p) => p.equity.toString())).toEqual([
      '100',
      '300',
      '250',
      '100',
      '100',
      '160',
      '310',
      '280',
    ]);
    expect(d.equity.map((p) => p.drawdown.toString())).toEqual([
      '0',
      '0',
      '50',
      '200',
      '200',
      '140',
      '0',
      '30',
    ]);
    expect(d.daily.map((x) => x.cumulative.toString())).toEqual(['300', '100', '160', '280']);
    expect(d.recent.map((r) => r.trade.id)).toEqual([
      't8',
      't7',
      't6',
      't5',
      't4',
      't3',
      't2',
      't1',
    ]);
  });

  it('₹50 bins for the P&L histogram', () => {
    const d = buildDashboard(BOOK, { filters: {}, timeZone: 'UTC', unit: 'currency' });
    expect(d.distributions.width?.toString()).toBe('50');
    expect(d.distributions.pnl.map((b) => [b.from.toString(), b.count])).toEqual([
      ['-150', 1],
      ['-50', 2],
      ['0', 1],
      ['50', 1],
      ['100', 1],
      ['150', 1],
      ['200', 1],
    ]);
    expect(d.distributions.r).toHaveLength(4);
    expect(d.distributions.duration).toEqual([
      expect.objectContaining({ key: '15–60m', trades: 8 }),
    ]);
  });

  it('currency equity starts at the initial balance', () => {
    const d = buildDashboard(BOOK, {
      filters: {},
      timeZone: 'UTC',
      unit: 'currency',
      initialBalance: '1000',
    });
    expect(d.equity[0]!.equity.toString()).toBe('1100');
    expect(d.kpis.maxDrawdownPercent?.toFixed(4)).toBe('0.1538');
  });

  it('R unit: figures over the four trades that have R; ratios stay in currency', () => {
    const d = buildDashboard(BOOK, { filters: {}, timeZone: 'UTC', unit: 'r', recentLimit: 3 });
    expect(d.excludedFromUnit).toBe(4);
    expect(d.kpis.netPnl?.toString()).toBe('1');
    expect(d.kpis.winRate?.toFixed(4)).toBe('0.5714');
    expect(d.equity.map((p) => p.equity.toString())).toEqual(['1', '3', '2.5', '1']);
    expect(d.recent.map((r) => r.value?.toString() ?? null)).toEqual([null, null, null]);
  });

  it('filters apply before everything else', () => {
    const d = buildDashboard(BOOK, {
      filters: { accountIds: ['B'] },
      timeZone: 'UTC',
      unit: 'currency',
    });
    expect(d.kpis.netPnl?.toString()).toBe('180');
    expect(d.calendar).toHaveLength(2);
  });

  it('empty and single-trade books', () => {
    const empty = buildDashboard([], { filters: {}, timeZone: 'UTC', unit: 'currency' });
    expect(empty.distributions.pnl).toEqual([]);
    expect(empty.distributions.width).toBeNull();
    const one = buildDashboard([BOOK[0]!], { filters: {}, timeZone: 'UTC', unit: 'currency' });
    expect(one.distributions.pnl).toEqual([expect.objectContaining({ count: 1 })]);
  });
});

describe('niceBinWidth', () => {
  it('picks 1, 2, 2.5 or 5 × 10ᵏ', () => {
    const w = (...v: string[]) => niceBinWidth(v.map(money))?.toString() ?? null;
    expect(w('0', '12')).toBe('1');
    expect(w('0', '24')).toBe('2');
    expect(w('0', '30')).toBe('2.5');
    expect(w('0', '0.5')).toBe('0.05');
    expect(w('0', '119')).toBe('10');
    expect(w('5', '5')).toBeNull();
    expect(w('5')).toBeNull();
  });
});
