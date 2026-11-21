import { Decimal } from 'decimal.js';

/**
 * Core's Decimal constructor: 40 significant digits, half-up rounding.
 * numeric(28,10) values need 28 digits; 40 leaves headroom for products and
 * quotients (weighted averages, ratios) before anything is rounded for display.
 */
export const D = Decimal.clone({ precision: 40, rounding: Decimal.ROUND_HALF_UP });

/**
 * All money and P&L values in TradeJournal are Decimal, never JS numbers.
 * Inputs are accepted as strings (preferred, lossless) or Decimal instances.
 * Plain numbers are rejected at the type level to stop float values leaking in.
 */
export type Money = Decimal;
export type DecimalInput = string | Decimal;

export const ZERO: Money = new D(0);

export function money(value: DecimalInput): Money {
  const d = new D(value);
  if (!d.isFinite()) {
    throw new RangeError(`Money value must be finite, got ${String(value)}`);
  }
  return d;
}

export function sumMoney(values: Iterable<Money>): Money {
  let total: Money = ZERO;
  for (const v of values) total = total.plus(v);
  return total;
}

/** Rounds for display/storage in a currency's minor unit (half-up, e.g. paise or cents). */
export function roundTo(value: Money, decimals: number): Money {
  return value.toDecimalPlaces(decimals, Decimal.ROUND_HALF_UP);
}
