import { money, ZERO, type DecimalInput, type Money } from './money.js';
import type { PositionSide } from './pnl.js';

export interface PriceBar {
  high: DecimalInput;
  low: DecimalInput;
}

export interface Excursions {
  /** Maximum adverse excursion: worst open P&L during the trade (≤ 0). */
  mae: Money;
  /** Maximum favorable excursion: best open P&L during the trade (≥ 0). */
  mfe: Money;
}

/**
 * MAE / MFE in money from the bars the trade was open for (docs/METRICS.md ›
 * MAE / MFE). LONG uses the lowest low / highest high; SHORT the reverse.
 */
export function excursions(
  position: {
    side: PositionSide;
    entryPrice: DecimalInput;
    quantity: DecimalInput;
    multiplier?: DecimalInput;
  },
  bars: readonly PriceBar[],
): Excursions {
  if (bars.length === 0) return { mae: ZERO, mfe: ZERO };
  const entry = money(position.entryPrice);
  const size = money(position.quantity).times(money(position.multiplier ?? '1'));
  let high = money(bars[0]!.high);
  let low = money(bars[0]!.low);
  for (const b of bars) {
    const h = money(b.high);
    const l = money(b.low);
    if (h.gt(high)) high = h;
    if (l.lt(low)) low = l;
  }
  const best = position.side === 'LONG' ? high.minus(entry) : entry.minus(low);
  const worst = position.side === 'LONG' ? low.minus(entry) : entry.minus(high);
  return {
    mfe: best.gt(0) ? best.times(size) : ZERO,
    mae: worst.lt(0) ? worst.times(size) : ZERO,
  };
}

export interface ExitEfficiency {
  /** gross ÷ MFE: 1 = exited at the best price, 0 = gave it all back, < 0 = lost. */
  efficiency: Money;
  /** MFE − gross: profit that was available but not captured. */
  leftOnTable: Money;
}

/** "Potential vs actual": how much of the best open profit the exit captured. */
export function exitEfficiency(
  grossPnl: Money,
  mfe: Money | null | undefined,
): ExitEfficiency | null {
  if (!mfe || mfe.lte(0)) return null;
  return { efficiency: grossPnl.dividedBy(mfe), leftOnTable: mfe.minus(grossPnl) };
}
