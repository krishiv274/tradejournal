import { Decimal } from 'decimal.js';

/**
 * All money and P&L values in TradeJournal are Decimal, never JS numbers.
 * Inputs are accepted as strings (preferred, lossless) or Decimal instances.
 * Plain numbers are rejected at the type level to stop float values leaking in.
 */
export type Money = Decimal;

export function money(value: string | Decimal): Money {
  const d = new Decimal(value);
  if (!d.isFinite()) {
    throw new RangeError(`Money value must be finite, got ${String(value)}`);
  }
  return d;
}

export function sumMoney(values: Iterable<Money>): Money {
  let total = new Decimal(0);
  for (const v of values) total = total.plus(v);
  return total;
}
