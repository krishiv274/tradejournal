import { money, sumMoney, ZERO, type DecimalInput, type Money } from './money.js';
import {
  byCloseTime,
  dailyPnl,
  drawdown,
  equityCurve,
  type DrawdownStats,
  type TradeOutcome,
} from './series.js';

export interface Summary {
  totalTrades: number;
  winners: number;
  losers: number;
  breakeven: number;
  netPnl: Money;
  grossPnl: Money;
  fees: Money;
  /** Σ net P&L of winning trades. */
  grossProfit: Money;
  /** |Σ net P&L of losing trades| (positive). */
  grossLoss: Money;
  /** winners ÷ (winners + losers), 0–1; break-even trades excluded. */
  winRate: Money | null;
  profitFactor: Money | null;
  avgWin: Money | null;
  /** Positive magnitude. */
  avgLoss: Money | null;
  avgWinLossRatio: Money | null;
  largestWin: Money | null;
  /** Most negative trade (a negative number). */
  largestLoss: Money | null;
  maxConsecutiveWins: number;
  maxConsecutiveLosses: number;
  /** Average net P&L per trade. */
  expectancy: Money | null;
  totalR: Money | null;
  avgR: Money | null;
  /** Σ quantity (shares/contracts/lots). */
  volume: Money;
  avgMae: Money | null;
  avgMfe: Money | null;
  drawdown: DrawdownStats;
  recoveryFactor: Money | null;
  avgHoldMs: number | null;
  tradingDays: number;
  winningDays: number;
  /** winningDays ÷ tradingDays, 0–1. */
  consistency: Money | null;
}

function average(values: Money[]): Money | null {
  return values.length ? sumMoney(values).dividedBy(values.length) : null;
}

function ratio(a: Money, b: Money): Money | null {
  return b.isZero() ? null : a.dividedBy(b);
}

/**
 * Every headline statistic for a set of closed trades (docs/METRICS.md). Pure:
 * the caller decides which trades are in scope (account, dates, archive rules).
 */
export function summarize(
  trades: readonly TradeOutcome[],
  opts: { timeZone: string; initialBalance?: DecimalInput },
): Summary {
  const ordered = byCloseTime(trades);
  const wins = ordered.filter((t) => t.netPnl.gt(0)).map((t) => t.netPnl);
  const losses = ordered.filter((t) => t.netPnl.lt(0)).map((t) => t.netPnl);

  const netPnl = sumMoney(ordered.map((t) => t.netPnl));
  const fees = sumMoney(ordered.map((t) => t.fees ?? ZERO));
  const grossPnl = sumMoney(ordered.map((t) => t.grossPnl ?? t.netPnl.plus(t.fees ?? ZERO)));
  const grossProfit = sumMoney(wins);
  const grossLoss = sumMoney(losses).abs();

  let maxWinStreak = 0;
  let maxLossStreak = 0;
  let winStreak = 0;
  let lossStreak = 0;
  for (const t of ordered) {
    // A break-even trade ends both streaks.
    winStreak = t.netPnl.gt(0) ? winStreak + 1 : 0;
    lossStreak = t.netPnl.lt(0) ? lossStreak + 1 : 0;
    maxWinStreak = Math.max(maxWinStreak, winStreak);
    maxLossStreak = Math.max(maxLossStreak, lossStreak);
  }

  const decisive = wins.length + losses.length;
  const avgWin = average(wins);
  const avgLossSigned = average(losses);
  const avgLoss = avgLossSigned?.abs() ?? null;

  const rs = ordered.flatMap((t) => (t.rMultiple ? [t.rMultiple] : []));
  const maes = ordered.flatMap((t) => (t.mae ? [t.mae] : []));
  const mfes = ordered.flatMap((t) => (t.mfe ? [t.mfe] : []));

  const start = money(opts.initialBalance ?? '0');
  const dd = drawdown(
    equityCurve(ordered, start).map((p) => p.equity),
    start,
  );

  const days = dailyPnl(ordered, opts.timeZone);
  const winningDays = days.filter((d) => d.pnl.gt(0)).length;
  const holds = ordered.map((t) => t.closedAt.getTime() - t.openedAt.getTime());

  return {
    totalTrades: ordered.length,
    winners: wins.length,
    losers: losses.length,
    breakeven: ordered.length - decisive,
    netPnl,
    grossPnl,
    fees,
    grossProfit,
    grossLoss,
    winRate: decisive ? money(String(wins.length)).dividedBy(decisive) : null,
    profitFactor: ratio(grossProfit, grossLoss),
    avgWin,
    avgLoss,
    avgWinLossRatio: avgWin && avgLoss ? ratio(avgWin, avgLoss) : null,
    largestWin: wins.length ? wins.reduce((m, v) => (v.gt(m) ? v : m)) : null,
    largestLoss: losses.length ? losses.reduce((m, v) => (v.lt(m) ? v : m)) : null,
    maxConsecutiveWins: maxWinStreak,
    maxConsecutiveLosses: maxLossStreak,
    expectancy: ordered.length ? netPnl.dividedBy(ordered.length) : null,
    totalR: rs.length ? sumMoney(rs) : null,
    avgR: average(rs),
    volume: sumMoney(ordered.map((t) => t.quantity ?? ZERO)),
    avgMae: average(maes),
    avgMfe: average(mfes),
    drawdown: dd,
    recoveryFactor: ratio(netPnl, dd.max),
    avgHoldMs: holds.length ? holds.reduce((a, b) => a + b, 0) / holds.length : null,
    tradingDays: days.length,
    winningDays,
    consistency: days.length ? money(String(winningDays)).dividedBy(days.length) : null,
  };
}
