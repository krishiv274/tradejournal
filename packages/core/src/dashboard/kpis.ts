import { money, type Money } from '../money.js';
import type { EdgeScore } from '../edge-score.js';
import type { Summary } from '../metrics.js';

/**
 * How a KPI is shown:
 * - `amount`   — a result that follows the units toggle (currency, %, R, points …)
 * - `money`    — always account currency (fees, gross P&L)
 * - `fraction` — 0–1, shown as a percentage
 * - `ratio`, `count`, `score` (0–100), `duration` (milliseconds)
 */
export type KpiKind = 'amount' | 'money' | 'fraction' | 'ratio' | 'count' | 'score' | 'duration';

export interface KpiDefinition {
  key: KpiKey;
  label: string;
  kind: KpiKind;
  /** True when a larger value is better (drives profit/loss colouring). */
  higherIsBetter: boolean;
  /** Where the value comes from: the currency summary or the summary in display units. */
  source: 'summary' | 'unit' | 'edge';
}

export const KPI_KEYS = [
  'netPnl',
  'winRate',
  'profitFactor',
  'expectancy',
  'avgWinLoss',
  'dayWinRate',
  'edgeScore',
  'totalTrades',
  'grossPnl',
  'fees',
  'avgWin',
  'avgLoss',
  'largestWin',
  'largestLoss',
  'maxDrawdown',
  'maxDrawdownPercent',
  'recoveryFactor',
  'totalR',
  'avgR',
  'avgHold',
  'maxConsecutiveWins',
  'maxConsecutiveLosses',
  'tradingDays',
  'volume',
  'avgMae',
  'avgMfe',
] as const;
export type KpiKey = (typeof KPI_KEYS)[number];

const def = (
  key: KpiKey,
  label: string,
  kind: KpiKind,
  source: KpiDefinition['source'],
  higherIsBetter = true,
): KpiDefinition => ({ key, label, kind, source, higherIsBetter });

export const KPI_CATALOG: Record<KpiKey, KpiDefinition> = {
  netPnl: def('netPnl', 'Net P&L', 'amount', 'unit'),
  winRate: def('winRate', 'Trade win %', 'fraction', 'summary'),
  profitFactor: def('profitFactor', 'Profit factor', 'ratio', 'summary'),
  expectancy: def('expectancy', 'Expectancy', 'amount', 'unit'),
  avgWinLoss: def('avgWinLoss', 'Avg win / avg loss', 'ratio', 'summary'),
  dayWinRate: def('dayWinRate', 'Day win %', 'fraction', 'summary'),
  edgeScore: def('edgeScore', 'Edge Score', 'score', 'edge'),
  totalTrades: def('totalTrades', 'Total trades', 'count', 'summary'),
  grossPnl: def('grossPnl', 'Gross P&L', 'money', 'summary'),
  fees: def('fees', 'Charges', 'money', 'summary', false),
  avgWin: def('avgWin', 'Average win', 'amount', 'unit'),
  avgLoss: def('avgLoss', 'Average loss', 'amount', 'unit', false),
  largestWin: def('largestWin', 'Largest win', 'amount', 'unit'),
  largestLoss: def('largestLoss', 'Largest loss', 'amount', 'unit'),
  maxDrawdown: def('maxDrawdown', 'Max drawdown', 'amount', 'unit', false),
  maxDrawdownPercent: def('maxDrawdownPercent', 'Max drawdown %', 'fraction', 'summary', false),
  recoveryFactor: def('recoveryFactor', 'Recovery factor', 'ratio', 'summary'),
  totalR: def('totalR', 'Total R', 'ratio', 'summary'),
  avgR: def('avgR', 'Average R', 'ratio', 'summary'),
  avgHold: def('avgHold', 'Avg hold time', 'duration', 'summary'),
  maxConsecutiveWins: def('maxConsecutiveWins', 'Max win streak', 'count', 'summary'),
  maxConsecutiveLosses: def('maxConsecutiveLosses', 'Max loss streak', 'count', 'summary', false),
  tradingDays: def('tradingDays', 'Trading days', 'count', 'summary'),
  volume: def('volume', 'Volume', 'count', 'summary'),
  avgMae: def('avgMae', 'Avg MAE', 'money', 'summary'),
  avgMfe: def('avgMfe', 'Avg MFE', 'money', 'summary'),
};

/** The five KPIs a new dashboard starts with. */
export const DEFAULT_KPIS: readonly KpiKey[] = [
  'netPnl',
  'winRate',
  'profitFactor',
  'dayWinRate',
  'avgWinLoss',
];

export const MAX_KPIS = 5;

const n = (v: number) => money(String(v));

/**
 * Every catalog KPI's value. `summary` is in account currency, `unitSummary` is the same
 * trades in the selected display unit (identical when the unit is currency). Nothing is
 * computed here beyond picking fields: the numbers are `summarize` and `edgeScore` outputs.
 */
export function kpiValues(
  summary: Summary,
  unitSummary: Summary,
  edge: EdgeScore,
): Record<KpiKey, Money | null> {
  const u = unitSummary;
  return {
    netPnl: u.netPnl,
    winRate: summary.winRate,
    profitFactor: summary.profitFactor,
    expectancy: u.expectancy,
    avgWinLoss: summary.avgWinLossRatio,
    dayWinRate: summary.consistency,
    edgeScore: edge.score,
    totalTrades: n(summary.totalTrades),
    grossPnl: summary.grossPnl,
    fees: summary.fees,
    avgWin: u.avgWin,
    avgLoss: u.avgLoss,
    largestWin: u.largestWin,
    largestLoss: u.largestLoss,
    maxDrawdown: u.drawdown.max,
    maxDrawdownPercent: summary.drawdown.maxPercent?.dividedBy(100) ?? null,
    recoveryFactor: summary.recoveryFactor,
    totalR: summary.totalR,
    avgR: summary.avgR,
    avgHold: summary.avgHoldMs === null ? null : n(Math.round(summary.avgHoldMs)),
    maxConsecutiveWins: n(summary.maxConsecutiveWins),
    maxConsecutiveLosses: n(summary.maxConsecutiveLosses),
    tradingDays: n(summary.tradingDays),
    volume: summary.volume,
    avgMae: summary.avgMae,
    avgMfe: summary.avgMfe,
  };
}
