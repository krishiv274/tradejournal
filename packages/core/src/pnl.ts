import { Decimal } from 'decimal.js';
import { money, type Money } from './money.js';

export type PositionSide = 'LONG' | 'SHORT';

export interface RoundTripInput {
  side: PositionSide;
  /** Units, shares, contracts or lots (positive). */
  quantity: string | Decimal;
  entryPrice: string | Decimal;
  exitPrice: string | Decimal;
  /** Contract multiplier / point value; "1" for cash equity. */
  multiplier?: string | Decimal;
  /** Total fees and charges for both legs, as a positive cost. */
  fees?: string | Decimal;
}

export interface RoundTripPnl {
  gross: Money;
  net: Money;
}

/**
 * P&L of a single, fully closed entry → exit round trip (see docs/METRICS.md).
 *
 *   gross = (exit − entry) × quantity × multiplier × direction   (LONG = +1, SHORT = −1)
 *   net   = gross − fees
 *
 * Multi-fill positions (FIFO/LIFO/WAVG matching) build on this in Phase 2.
 */
export function roundTripPnl(input: RoundTripInput): RoundTripPnl {
  const quantity = money(input.quantity);
  const entry = money(input.entryPrice);
  const exit = money(input.exitPrice);
  const multiplier = money(input.multiplier ?? '1');
  const fees = money(input.fees ?? '0');

  if (quantity.lte(0)) throw new RangeError('quantity must be positive');
  if (multiplier.lte(0)) throw new RangeError('multiplier must be positive');
  if (entry.isNeg() || exit.isNeg()) throw new RangeError('prices must not be negative');
  if (fees.isNeg()) throw new RangeError('fees are a positive cost');

  const direction = input.side === 'LONG' ? 1 : -1;
  const gross = exit.minus(entry).times(quantity).times(multiplier).times(direction);
  return { gross, net: gross.minus(fees) };
}

/**
 * R-multiple = net P&L ÷ planned risk. Undefined (null) without a positive risk.
 */
export function rMultiple(
  net: Money,
  initialRisk: string | Decimal | null | undefined,
): Money | null {
  if (initialRisk === null || initialRisk === undefined) return null;
  const risk = money(initialRisk);
  if (risk.lte(0)) return null;
  return net.dividedBy(risk);
}
