import {
  byDayOfWeek,
  byDuration,
  byHourOfDay,
  histogram,
  rDistribution,
  type BucketStats,
  type HistogramBin,
} from '../buckets.js';
import { edgeScore, type EdgeScore } from '../edge-score.js';
import { summarize, type Summary } from '../metrics.js';
import { D, money, type DecimalInput, type Money } from '../money.js';
import { byCloseTime, dailyPnl, drawdown, equityCurve, type DailyPnl } from '../series.js';
import type { DisplayUnit } from '../units.js';
import { calendarDays, type CalendarDay } from './calendar.js';
import { filterTrades, type DashboardFilters, type DashboardTrade } from './filters.js';
import { kpiValues, type KpiKey } from './kpis.js';
import { inUnit, tradeValue } from './units.js';

export interface EquitySeriesPoint {
  at: Date;
  /** This trade's result in the display unit. */
  value: Money;
  /** Running total in the display unit; in currency it starts at the initial balance. */
  equity: Money;
  /** Distance below the running peak (≥ 0). */
  drawdown: Money;
}

export interface RecentTrade {
  trade: DashboardTrade;
  /** Result in the display unit (null when the trade has none in that unit). */
  value: Money | null;
}

export interface Dashboard {
  unit: DisplayUnit;
  /** Trades after filtering. */
  tradeCount: number;
  /** Filtered trades with no value in the display unit (left out of unit figures). */
  excludedFromUnit: number;
  summary: Summary;
  unitSummary: Summary;
  edge: EdgeScore;
  kpis: Record<KpiKey, Money | null>;
  equity: EquitySeriesPoint[];
  daily: DailyPnl[];
  calendar: CalendarDay[];
  distributions: {
    /** Bin width chosen for the result histogram. */
    width: Money | null;
    pnl: HistogramBin[];
    r: HistogramBin[];
    dayOfWeek: BucketStats<number>[];
    hour: BucketStats<number>[];
    duration: BucketStats<string>[];
  };
  recent: RecentTrade[];
}

export interface DashboardOptions {
  filters: DashboardFilters;
  timeZone: string;
  unit: DisplayUnit;
  /** Starting balance of the accounts in scope; the currency equity curve starts here. */
  initialBalance?: DecimalInput;
  recentLimit?: number;
}

const NICE = ['1', '2', '2.5', '5'];

/**
 * A "nice" histogram bin width giving roughly `target` bins over the values' range:
 * 1, 2, 2.5 or 5 × 10ᵏ. Null for an empty or single-valued set.
 */
export function niceBinWidth(values: readonly Money[], target = 12): Money | null {
  if (values.length < 2) return null;
  const min = values.reduce((m, v) => (v.lt(m) ? v : m));
  const max = values.reduce((m, v) => (v.gt(m) ? v : m));
  const span = max.minus(min);
  if (span.isZero()) return null;
  const raw = span.dividedBy(target);
  const exp = D.pow(10, raw.log(10).floor());
  for (const step of NICE) {
    const w = exp.times(step);
    if (w.gte(raw)) return w;
  }
  return exp.times(10);
}

/**
 * Everything the dashboard widgets show for one currency's trades, from core functions
 * only (docs/METRICS.md › Dashboard). The caller passes trades of one currency.
 */
export function buildDashboard(all: readonly DashboardTrade[], opts: DashboardOptions): Dashboard {
  const { timeZone, unit } = opts;
  const trades = byCloseTime(filterTrades(all, opts.filters, timeZone));
  const { trades: unitTrades, excluded } = inUnit(trades, unit);
  const start = unit === 'currency' ? money(opts.initialBalance ?? '0') : money('0');

  const summary = summarize(trades, { timeZone, initialBalance: opts.initialBalance ?? '0' });
  const unitSummary =
    unit === 'currency' ? summary : summarize(unitTrades, { timeZone, initialBalance: '0' });
  const edge = edgeScore(summary);

  const curve = equityCurve(unitTrades, start);
  const dd = drawdown(
    curve.map((p) => p.equity),
    start,
  );
  const equity = curve.map((p, i) => ({
    at: p.at,
    value: p.pnl,
    equity: p.equity,
    drawdown: dd.series[i]!,
  }));

  const values = unitTrades.map((t) => t.netPnl);
  const width = niceBinWidth(values);
  const recentLimit = opts.recentLimit ?? 50;

  return {
    unit,
    tradeCount: trades.length,
    excludedFromUnit: excluded,
    summary,
    unitSummary,
    edge,
    kpis: kpiValues(summary, unitSummary, edge),
    equity,
    daily: dailyPnl(unitTrades, timeZone),
    calendar: calendarDays(unitTrades, timeZone),
    distributions: {
      width,
      pnl: width ? histogram(values, width) : values.length ? histogram(values, '1') : [],
      r: rDistribution(trades),
      dayOfWeek: byDayOfWeek(unitTrades, timeZone),
      hour: byHourOfDay(unitTrades, timeZone),
      duration: byDuration(unitTrades),
    },
    recent: [...trades]
      .reverse()
      .slice(0, recentLimit)
      .map((trade) => ({ trade, value: tradeValue(trade, unit) })),
  };
}
