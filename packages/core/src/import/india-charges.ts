import { indianCharges, type IndianExchange, type IndianSegment } from '../charges.js';
import { money, ZERO, type Money } from '../money.js';
import { localDate } from '../time.js';
import type { ImportedExecution, ImportOptions } from './importer.js';

/** What a fill needs for an Indian charges estimate (tradebooks omit charges). */
export interface IndianChargeMeta {
  kind: 'EQUITY' | 'FUTURES' | 'OPTIONS';
  exchange: IndianExchange;
}

export type EquityProduct = 'INTRADAY' | 'DELIVERY';

export function indianSegment(
  kind: IndianChargeMeta['kind'],
  product: EquityProduct,
): IndianSegment {
  if (kind === 'FUTURES') return 'FUTURES';
  if (kind === 'OPTIONS') return 'OPTIONS';
  return product === 'DELIVERY' ? 'EQUITY_DELIVERY' : 'EQUITY_INTRADAY';
}

/** Charges for one fill as one order (ADR-020/024). */
export function indianFillFee(
  meta: IndianChargeMeta,
  product: EquityProduct,
  side: 'BUY' | 'SELL',
  value: Money,
): Money {
  return indianCharges({
    segment: indianSegment(meta.kind, product),
    exchange: meta.exchange,
    buyValue: side === 'BUY' ? value : '0',
    sellValue: side === 'SELL' ? value : '0',
  }).total;
}

/**
 * Sets the estimated charges on Indian fills once the whole file is parsed, so the
 * equity product can be inferred (ADR-025). With `equityProduct` unset ("auto"),
 * equity fills in a symbol that was bought and sold back to flat within one local
 * trading day count as intraday; everything else (held overnight) as delivery.
 * An explicit INTRADAY/DELIVERY option applies to every equity fill.
 */
export function applyIndianCharges(
  executions: ImportedExecution[],
  pending: { index: number; meta: IndianChargeMeta }[],
  opts: ImportOptions,
): void {
  const dayKey = (e: ImportedExecution) => `${e.symbol}|${localDate(e.executedAt, opts.timeZone)}`;
  const intradayDays = new Set<string>();
  if (opts.equityProduct === undefined || opts.equityProduct === 'AUTO') {
    const days = new Map<string, { net: Money; buy: boolean; sell: boolean }>();
    for (const { index, meta } of pending) {
      if (meta.kind !== 'EQUITY') continue;
      const e = executions[index]!;
      const d = days.get(dayKey(e)) ?? { net: ZERO, buy: false, sell: false };
      const q = money(e.quantity);
      days.set(dayKey(e), {
        net: e.side === 'BUY' ? d.net.plus(q) : d.net.minus(q),
        buy: d.buy || e.side === 'BUY',
        sell: d.sell || e.side === 'SELL',
      });
    }
    for (const [key, d] of days) if (d.buy && d.sell && d.net.isZero()) intradayDays.add(key);
  }

  for (const { index, meta } of pending) {
    const e = executions[index]!;
    const product: EquityProduct =
      opts.equityProduct === 'INTRADAY' || opts.equityProduct === 'DELIVERY'
        ? opts.equityProduct
        : intradayDays.has(dayKey(e))
          ? 'INTRADAY'
          : 'DELIVERY';
    const value = money(e.quantity).times(e.price).times(e.multiplier);
    e.fees = indianFillFee(meta, product, e.side, value).toString();
  }
}
