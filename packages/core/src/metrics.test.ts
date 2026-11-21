import { describe, expect, it } from 'vitest';
import { edgeScore, EDGE_WEIGHTS } from './edge-score.js';
import { summarize } from './metrics.js';
import { money } from './money.js';
import { dailyPnl, drawdown, equityCurve, type TradeOutcome } from './series.js';

/** Trade closing on 2026-11-0{day} at {hour}:00 UTC, held 30 minutes. */
function trade(
  net: string,
  day: number,
  hour: number,
  extra: Partial<TradeOutcome> = {},
): TradeOutcome {
  const closedAt = new Date(Date.UTC(2026, 10, day, hour));
  return {
    netPnl: money(net),
    fees: money('2'),
    openedAt: new Date(closedAt.getTime() - 30 * 60_000),
    closedAt,
    quantity: money('10'),
    ...extra,
  };
}

// METRICS › Summary statistics, worked example (8 trades over 4 days).
const BOOK: TradeOutcome[] = [
  trade('100', 2, 10, { rMultiple: money('1'), mae: money('-20'), mfe: money('150') }),
  trade('200', 2, 11, { rMultiple: money('2'), mae: money('-10'), mfe: money('250') }),
  trade('-50', 3, 10, { rMultiple: money('-0.5') }),
  trade('-150', 3, 11, { rMultiple: money('-1.5') }),
  trade('0', 4, 10),
  trade('60', 4, 11),
  trade('150', 5, 10),
  trade('-30', 5, 11),
];

describe('summarize (METRICS worked example)', () => {
  // Shuffled input: summarize must order by close time itself.
  const s = summarize([...BOOK].reverse(), { timeZone: 'UTC' });

  it('counts and totals', () => {
    expect([s.totalTrades, s.winners, s.losers, s.breakeven]).toEqual([8, 4, 3, 1]);
    expect(s.netPnl.toString()).toBe('280');
    expect(s.fees.toString()).toBe('16');
    expect(s.grossPnl.toString()).toBe('296');
    expect(s.grossProfit.toString()).toBe('510');
    expect(s.grossLoss.toString()).toBe('230');
    expect(s.volume.toString()).toBe('80');
  });

  it('win rate excludes break-even; profit factor; averages', () => {
    expect(s.winRate!.toFixed(6)).toBe('0.571429');
    expect(s.profitFactor!.toFixed(6)).toBe('2.217391');
    expect(s.avgWin!.toString()).toBe('127.5');
    expect(s.avgLoss!.toFixed(6)).toBe('76.666667');
    expect(s.avgWinLossRatio!.toFixed(6)).toBe('1.663043');
    expect(s.largestWin!.toString()).toBe('200');
    expect(s.largestLoss!.toString()).toBe('-150');
    expect(s.expectancy!.toString()).toBe('35');
  });

  it('streaks: break-even ends both', () => {
    expect(s.maxConsecutiveWins).toBe(2);
    expect(s.maxConsecutiveLosses).toBe(2);
  });

  it('R, MAE and MFE use only trades that have them', () => {
    expect(s.totalR!.toString()).toBe('1');
    expect(s.avgR!.toString()).toBe('0.25');
    expect(s.avgMae!.toString()).toBe('-15');
    expect(s.avgMfe!.toString()).toBe('200');
  });

  it('drawdown and recovery factor', () => {
    expect(s.drawdown.max.toString()).toBe('200');
    expect(s.drawdown.maxPercent!.toFixed(4)).toBe('66.6667');
    expect(s.drawdown.average.toString()).toBe('115');
    expect(s.drawdown.current.toString()).toBe('30');
    expect(s.recoveryFactor!.toString()).toBe('1.4');
  });

  it('days and consistency', () => {
    expect(s.tradingDays).toBe(4);
    expect(s.winningDays).toBe(3);
    expect(s.consistency!.toString()).toBe('0.75');
    expect(s.avgHoldMs).toBe(30 * 60_000);
  });
});

describe('summarize edge cases', () => {
  it('an empty book has nulls, zeros and no division errors', () => {
    const s = summarize([], { timeZone: 'UTC' });
    expect(s.totalTrades).toBe(0);
    expect([s.winRate, s.profitFactor, s.avgWin, s.avgLoss, s.expectancy, s.consistency]).toEqual([
      null,
      null,
      null,
      null,
      null,
      null,
    ]);
    expect([s.largestWin, s.largestLoss, s.totalR, s.avgMae, s.avgHoldMs]).toEqual([
      null,
      null,
      null,
      null,
      null,
    ]);
    expect(s.drawdown.max.toString()).toBe('0');
    expect(s.recoveryFactor).toBeNull();
  });

  it('defaults gross to net + fees and fees to 0', () => {
    const s = summarize([{ netPnl: money('5'), openedAt: new Date(0), closedAt: new Date(1000) }], {
      timeZone: 'UTC',
    });
    expect(s.grossPnl.toString()).toBe('5');
    expect(s.fees.toString()).toBe('0');
    expect(s.volume.toString()).toBe('0');
  });

  it('measures drawdown % from the initial balance', () => {
    const s = summarize([trade('-500', 2, 10)], { timeZone: 'UTC', initialBalance: '10000' });
    expect(s.drawdown.max.toString()).toBe('500');
    expect(s.drawdown.maxPercent!.toString()).toBe('5');
  });
});

describe('drawdown', () => {
  it('has no % when the peak is not positive', () => {
    const d = drawdown([money('-10'), money('-30'), money('-5')]);
    expect(d.max.toString()).toBe('30');
    expect(d.maxPercent).toBeNull();
    expect(d.series.map(String)).toEqual(['10', '30', '5']);
  });

  it('is zero for a rising curve', () => {
    const d = drawdown([money('1'), money('2')]);
    expect([d.max, d.average, d.current].map(String)).toEqual(['0', '0', '0']);
  });
});

describe('equityCurve / dailyPnl', () => {
  it('starts from the initial balance', () => {
    const curve = equityCurve(BOOK.slice(0, 2), '1000');
    expect(curve.map((p) => p.equity.toString())).toEqual(['1100', '1300']);
  });

  it('groups by close date with a running total (METRICS worked example)', () => {
    const days = dailyPnl(BOOK, 'UTC');
    expect(days.map((d) => [d.date, d.pnl.toString(), d.cumulative.toString()])).toEqual([
      ['2026-11-02', '300', '300'],
      ['2026-11-03', '-200', '100'],
      ['2026-11-04', '60', '160'],
      ['2026-11-05', '120', '280'],
    ]);
    expect(days[2]).toMatchObject({ trades: 2, wins: 1, losses: 0 });
  });
});

describe('edgeScore', () => {
  it('weights sum to 100', () => {
    expect(Object.values(EDGE_WEIGHTS).reduce((a, b) => a + b, 0)).toBe(100);
  });

  it('scores the worked example 70.4 (METRICS worked example)', () => {
    const e = edgeScore(summarize(BOOK, { timeZone: 'UTC' }));
    const sub = Object.fromEntries(e.components.map((c) => [c.key, c.subscore.toFixed(2)]));
    expect(sub).toEqual({
      profitFactor: '73.91',
      avgWinLoss: '66.52',
      maxDrawdown: '60.78',
      winRate: '95.24',
      recoveryFactor: '46.67',
      consistency: '75.00',
    });
    expect(e.score.toString()).toBe('70.4');
  });

  it('caps ratios at 100 and gives a loss-free book full marks where undefined', () => {
    const e = edgeScore(summarize([trade('100', 2, 10), trade('50', 3, 10)], { timeZone: 'UTC' }));
    expect(e.score.toString()).toBe('100');
  });

  it('a losing book scores low and an empty book scores 0', () => {
    const losing = edgeScore(
      summarize([trade('-100', 2, 10), trade('-50', 3, 10)], { timeZone: 'UTC' }),
    );
    expect(losing.score.toString()).toBe('0');
    expect(edgeScore(summarize([], { timeZone: 'UTC' })).score.toString()).toBe('0');
  });

  it('clamps a huge profit factor to 100', () => {
    const e = edgeScore(summarize([trade('1000', 2, 10), trade('-1', 3, 10)], { timeZone: 'UTC' }));
    expect(e.components.find((c) => c.key === 'profitFactor')!.subscore.toString()).toBe('100');
  });
});
