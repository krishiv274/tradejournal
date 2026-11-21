import { money, sumMoney, type DecimalInput, type Money } from './money.js';
import type { TradeOutcome } from './series.js';
import { localParts } from './time.js';

export interface BucketStats<K> {
  key: K;
  trades: number;
  wins: number;
  losses: number;
  netPnl: Money;
  /** wins ÷ (wins + losses); null if all break-even. */
  winRate: Money | null;
}

/** Groups trades by `keyOf` and computes per-bucket stats, ordered by `order`. */
export function bucketBy<K>(
  trades: readonly TradeOutcome[],
  keyOf: (t: TradeOutcome) => K,
  order: (a: K, b: K) => number,
): BucketStats<K>[] {
  const groups = new Map<K, TradeOutcome[]>();
  for (const t of trades) {
    const k = keyOf(t);
    groups.set(k, [...(groups.get(k) ?? []), t]);
  }
  return [...groups.entries()]
    .sort(([a], [b]) => order(a, b))
    .map(([key, list]) => {
      const wins = list.filter((t) => t.netPnl.gt(0)).length;
      const losses = list.filter((t) => t.netPnl.lt(0)).length;
      return {
        key,
        trades: list.length,
        wins,
        losses,
        netPnl: sumMoney(list.map((t) => t.netPnl)),
        winRate: wins + losses ? money(String(wins)).dividedBy(wins + losses) : null,
      };
    });
}

const numeric = (a: number, b: number) => a - b;

/** Hour (0–23) the trade was opened, in `timeZone`. */
export function byHourOfDay(trades: readonly TradeOutcome[], timeZone: string) {
  return bucketBy(trades, (t) => localParts(t.openedAt, timeZone).hour, numeric);
}

/** ISO weekday (1 = Mon … 7 = Sun) the trade was opened, in `timeZone`. */
export function byDayOfWeek(trades: readonly TradeOutcome[], timeZone: string) {
  return bucketBy(trades, (t) => localParts(t.openedAt, timeZone).weekday, numeric);
}

/** Holding-time buckets, upper bounds exclusive, in milliseconds. */
export const DURATION_BUCKETS = [
  { label: '< 1m', maxMs: 60_000 },
  { label: '1–5m', maxMs: 5 * 60_000 },
  { label: '5–15m', maxMs: 15 * 60_000 },
  { label: '15–60m', maxMs: 60 * 60_000 },
  { label: '1–4h', maxMs: 4 * 3_600_000 },
  { label: '4h–1d', maxMs: 24 * 3_600_000 },
  { label: '1d+', maxMs: Number.POSITIVE_INFINITY },
] as const;
export type DurationLabel = (typeof DURATION_BUCKETS)[number]['label'];

export function durationLabel(ms: number): DurationLabel {
  return DURATION_BUCKETS.find((b) => ms < b.maxMs)!.label;
}

export function byDuration(trades: readonly TradeOutcome[]) {
  const index = (l: DurationLabel) => DURATION_BUCKETS.findIndex((b) => b.label === l);
  return bucketBy(
    trades,
    (t) => durationLabel(t.closedAt.getTime() - t.openedAt.getTime()),
    (a, b) => index(a) - index(b),
  );
}

export interface HistogramBin {
  /** Inclusive lower edge. */
  from: Money;
  /** Exclusive upper edge. */
  to: Money;
  count: number;
}

/**
 * Fixed-width histogram: value v lands in [k·w, (k+1)·w) with k = floor(v / w).
 * Only non-empty bins are returned, ascending.
 */
export function histogram(values: readonly Money[], width: DecimalInput): HistogramBin[] {
  const w = money(width);
  if (w.lte(0)) throw new RangeError('histogram width must be positive');
  const bins = new Map<string, HistogramBin>();
  for (const v of values) {
    const from = v.dividedBy(w).floor().times(w);
    const key = from.toString();
    const bin = bins.get(key) ?? { from, to: from.plus(w), count: 0 };
    bin.count += 1;
    bins.set(key, bin);
  }
  return [...bins.values()].sort((a, b) => a.from.comparedTo(b.from));
}

export function pnlDistribution(trades: readonly TradeOutcome[], width: DecimalInput) {
  return histogram(
    trades.map((t) => t.netPnl),
    width,
  );
}

export function rDistribution(trades: readonly TradeOutcome[], width: DecimalInput = '0.5') {
  return histogram(
    trades.flatMap((t) => (t.rMultiple ? [t.rMultiple] : [])),
    width,
  );
}
