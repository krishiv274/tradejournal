import { D, money, roundTo, ZERO, type Money } from './money.js';
import type { Summary } from './metrics.js';

export type EdgeComponentKey =
  'profitFactor' | 'avgWinLoss' | 'maxDrawdown' | 'winRate' | 'recoveryFactor' | 'consistency';

export interface EdgeComponent {
  key: EdgeComponentKey;
  /** Percentage weight; the six weights sum to 100. */
  weight: number;
  /** 0–100 sub-score. */
  subscore: Money;
}

export interface EdgeScore {
  /** 0–100, one decimal place. */
  score: Money;
  components: EdgeComponent[];
}

export const EDGE_WEIGHTS: Record<EdgeComponentKey, number> = {
  profitFactor: 25,
  avgWinLoss: 20,
  maxDrawdown: 20,
  winRate: 15,
  recoveryFactor: 10,
  consistency: 10,
};

/** Value at which a ratio earns the full 100 sub-score (docs/METRICS.md › Edge Score). */
export const EDGE_CAPS = {
  profitFactor: '3',
  avgWinLoss: '2.5',
  winRate: '0.6',
  recoveryFactor: '3',
} as const;

const HUNDRED = new D(100);

/** Linear 0–100 scale reaching 100 at `cap`; negatives clamp to 0. */
function scaled(value: Money, cap: string): Money {
  if (value.lte(0)) return ZERO;
  const s = value.dividedBy(cap).times(100);
  return s.gt(HUNDRED) ? HUNDRED : s;
}

/**
 * Composite 0–100 score of trading quality: profit factor 25%, average win/loss
 * ratio 20%, max drawdown 20%, win rate 15%, recovery factor 10%, consistency 10%.
 */
export function edgeScore(s: Summary): EdgeScore {
  const noLosses = s.grossLoss.isZero() && s.grossProfit.gt(0);

  const sub: Record<EdgeComponentKey, Money> = {
    profitFactor: s.profitFactor
      ? scaled(s.profitFactor, EDGE_CAPS.profitFactor)
      : noLosses
        ? HUNDRED
        : ZERO,
    avgWinLoss: s.avgWinLossRatio
      ? scaled(s.avgWinLossRatio, EDGE_CAPS.avgWinLoss)
      : noLosses
        ? HUNDRED
        : ZERO,
    // Drawdown relative to what was earned: none → 100; giving back ≥ all gross profit → 0.
    maxDrawdown: s.grossProfit.isZero()
      ? ZERO
      : HUNDRED.minus(s.drawdown.max.dividedBy(s.grossProfit).times(100)).clampedTo(0, 100),
    winRate: s.winRate ? scaled(s.winRate, EDGE_CAPS.winRate) : ZERO,
    recoveryFactor: s.recoveryFactor
      ? scaled(s.recoveryFactor, EDGE_CAPS.recoveryFactor)
      : s.netPnl.gt(0)
        ? HUNDRED
        : ZERO,
    consistency: s.consistency ? s.consistency.times(100) : ZERO,
  };

  const components = (Object.keys(EDGE_WEIGHTS) as EdgeComponentKey[]).map((key) => ({
    key,
    weight: EDGE_WEIGHTS[key],
    subscore: sub[key],
  }));
  const total = components.reduce(
    (acc, c) => acc.plus(c.subscore.times(c.weight).dividedBy(100)),
    money('0'),
  );
  return { score: s.totalTrades === 0 ? ZERO : roundTo(total, 1), components };
}
