import { money, ZERO, type DecimalInput, type Money } from './money.js';
import { localDate } from './time.js';

/** The minimum a closed trade needs for series, buckets and metrics. */
export interface TradeOutcome {
  netPnl: Money;
  grossPnl?: Money | undefined;
  fees?: Money | undefined;
  openedAt: Date;
  closedAt: Date;
  quantity?: Money | undefined;
  rMultiple?: Money | null | undefined;
  mae?: Money | null | undefined;
  mfe?: Money | null | undefined;
}

/** Trades in the order they were realized: close time, then open time. */
export function byCloseTime<T extends TradeOutcome>(trades: readonly T[]): T[] {
  return [...trades].sort(
    (a, b) =>
      a.closedAt.getTime() - b.closedAt.getTime() || a.openedAt.getTime() - b.openedAt.getTime(),
  );
}

export interface EquityPoint {
  at: Date;
  pnl: Money;
  /** Running balance after this trade: initial + Σ net P&L so far. */
  equity: Money;
}

export function equityCurve(
  trades: readonly TradeOutcome[],
  initialBalance: DecimalInput = '0',
): EquityPoint[] {
  let equity = money(initialBalance);
  return byCloseTime(trades).map((t) => {
    equity = equity.plus(t.netPnl);
    return { at: t.closedAt, pnl: t.netPnl, equity };
  });
}

export interface DrawdownStats {
  /** Largest peak-to-trough fall, as a positive amount. */
  max: Money;
  /** max as % of the peak it fell from; null when that peak was ≤ 0. */
  maxPercent: Money | null;
  /** Mean depth of the distinct drawdown episodes (0 if none). */
  average: Money;
  /** How far below the running peak the last point is. */
  current: Money;
  /** Drawdown after each point (≥ 0), aligned with the input. */
  series: Money[];
}

/**
 * Drawdown over an equity sequence that starts at `start` (docs/METRICS.md ›
 * Drawdown). An episode runs from the first point below a peak until equity
 * gets back to that peak; its depth is the largest fall inside it.
 */
export function drawdown(equities: readonly Money[], start: DecimalInput = '0'): DrawdownStats {
  let peak = money(start);
  let max: Money = ZERO;
  let maxPercent: Money | null = null;
  let episodeDepth: Money = ZERO;
  const depths: Money[] = [];
  const series: Money[] = [];

  for (const equity of equities) {
    if (equity.gte(peak)) {
      if (episodeDepth.gt(0)) depths.push(episodeDepth);
      episodeDepth = ZERO;
      peak = equity;
      series.push(ZERO);
      continue;
    }
    const dd = peak.minus(equity);
    series.push(dd);
    if (dd.gt(episodeDepth)) episodeDepth = dd;
    if (dd.gt(max)) {
      max = dd;
      maxPercent = peak.gt(0) ? dd.dividedBy(peak).times(100) : null;
    }
  }
  if (episodeDepth.gt(0)) depths.push(episodeDepth);

  const average = depths.length
    ? depths.reduce((s, d) => s.plus(d), ZERO).dividedBy(depths.length)
    : ZERO;
  return { max, maxPercent, average, current: series.at(-1) ?? ZERO, series };
}

export interface DailyPnl {
  /** YYYY-MM-DD in the requested time zone. */
  date: string;
  pnl: Money;
  trades: number;
  wins: number;
  losses: number;
  cumulative: Money;
}

/**
 * Net P&L per calendar day, bucketing each trade by its close time in
 * `timeZone` (DST-safe), with a running cumulative total.
 */
export function dailyPnl(trades: readonly TradeOutcome[], timeZone: string): DailyPnl[] {
  const days = new Map<string, Omit<DailyPnl, 'cumulative'>>();
  for (const t of trades) {
    const date = localDate(t.closedAt, timeZone);
    const day = days.get(date) ?? { date, pnl: ZERO, trades: 0, wins: 0, losses: 0 };
    day.pnl = day.pnl.plus(t.netPnl);
    day.trades += 1;
    if (t.netPnl.gt(0)) day.wins += 1;
    if (t.netPnl.lt(0)) day.losses += 1;
    days.set(date, day);
  }
  let cumulative: Money = ZERO;
  return [...days.values()]
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((d) => {
      cumulative = cumulative.plus(d.pnl);
      return { ...d, cumulative };
    });
}
