import type { IndianExchange } from '../../charges.js';
import { money, roundTo } from '../../money.js';
import { indianFillFee, type IndianChargeMeta } from '../india-charges.js';
import {
  defineImporter,
  type AssetClassCode,
  type ImportedExecution,
  type ParsedFill,
} from '../importer.js';
import { parseDateTime, parsePositive, parsePrice, parseSide } from '../parse.js';

/**
 * Indian broker tradebooks report quantity in units (a NIFTY lot of 75 is "75"),
 * so the multiplier is 1. They omit charges, so each fill's charges are estimated
 * with the core charges engine (ADR-020); contract notes remain authoritative.
 */
export function indianInstrument(
  symbol: string,
  segmentHint = '',
): { assetClass: AssetClassCode; kind: IndianChargeMeta['kind'] } {
  const s = symbol.toUpperCase().replace(/\s+/g, '');
  const hint = segmentHint.toUpperCase();
  if (/FUT$/.test(s) || /FUT/.test(hint)) return { assetClass: 'FUTURE', kind: 'FUTURES' };
  if (/\d(CE|PE)$/.test(s) || /OPT|CE$|PE$/.test(hint))
    return { assetClass: 'OPTION', kind: 'OPTIONS' };
  return { assetClass: 'EQUITY', kind: 'EQUITY' };
}

const exchangeOf = (exchange?: string): IndianExchange =>
  exchange?.toUpperCase().startsWith('BSE') || exchange?.toUpperCase() === 'BFO' ? 'BSE' : 'NSE';

/**
 * A tradebook fill. Charges are not computed here: the importer estimates them
 * after the whole file is read, when intraday vs delivery can be inferred.
 */
export function indianFill(f: {
  id?: string | undefined;
  symbol: string;
  side: 'BUY' | 'SELL';
  quantity: string;
  price: string;
  executedAt: Date;
  exchange?: string;
  segmentHint?: string;
}): ParsedFill {
  // Angel One appends the series (SBIN-EQ); the journal keys on the bare symbol.
  const symbol = f.symbol
    .toUpperCase()
    .replace(/\s+/g, '')
    .replace(/-(EQ|BE|BZ)$/, '');
  const inst = indianInstrument(symbol, f.segmentHint);
  return {
    id: f.id,
    symbol,
    side: f.side,
    quantity: f.quantity,
    price: f.price,
    executedAt: f.executedAt,
    assetClass: inst.assetClass,
    multiplier: '1',
    indianCharges: { kind: inst.kind, exchange: exchangeOf(f.exchange) },
  };
}

/** Zerodha Console → Reports → Tradebook (equity or F&O), CSV or XLSX. */
export const zerodha = defineImporter({
  id: 'zerodha',
  label: 'Zerodha (Console tradebook)',
  hint: 'Console → Reports → Tradebook → download CSV/XLSX for each segment.',
  columns: {
    symbol: ['symbol', 'tradingsymbol'],
    date: ['trade_date', 'trade date'],
    time: ['order_execution_time', 'order execution time'],
    exchange: ['exchange'],
    segment: ['segment'],
    side: ['trade_type', 'trade type'],
    quantity: ['quantity'],
    price: ['price'],
    id: ['trade_id', 'trade id'],
  },
  required: ['symbol', 'side', 'quantity', 'price', 'id', 'time'],
  row: ({ get, opts }) =>
    indianFill({
      id: get('id'),
      symbol: get('symbol'),
      side: parseSide(get('side')),
      quantity: parsePositive(get('quantity'), 'quantity'),
      price: parsePrice(get('price')),
      // order_execution_time is a full local timestamp; fall back to the trade date.
      executedAt: parseDateTime(get('time') || get('date'), opts),
      exchange: get('exchange'),
      segmentHint: get('segment'),
    }),
});

/** Upstox → Reports → Trade report (equity / F&O). */
export const upstox = defineImporter({
  id: 'upstox',
  label: 'Upstox (trade report)',
  hint: 'Reports → Trade report → choose segment and dates → download.',
  columns: {
    date: ['date', 'trade date'],
    time: ['trade time', 'time'],
    symbol: ['scrip name', 'symbol', 'company', 'instrument'],
    exchange: ['exchange'],
    segment: ['segment', 'instrument type'],
    side: ['side', 'buy/sell', 'transaction type'],
    quantity: ['quantity', 'qty'],
    price: ['price', 'trade price', 'rate'],
    id: ['trade num', 'trade no', 'trade number'],
    scrip: ['scrip code'],
  },
  required: ['date', 'symbol', 'side', 'quantity', 'price', 'id', 'scrip'],
  row: ({ get, opts }) =>
    indianFill({
      id: get('id'),
      symbol: get('symbol'),
      side: parseSide(get('side')),
      quantity: parsePositive(get('quantity'), 'quantity'),
      price: parsePrice(get('price')),
      executedAt: parseDateTime(get('date'), { ...opts, order: 'DMY' }, get('time')),
      exchange: get('exchange'),
      segmentHint: get('segment'),
    }),
});

/** Angel One → Reports → Trade book. */
export const angelOne = defineImporter({
  id: 'angelone',
  label: 'Angel One (trade book)',
  hint: 'Reports → Trade book → export.',
  columns: {
    date: ['trade date'],
    time: ['trade time'],
    symbol: ['symbol', 'scrip', 'trading symbol'],
    exchange: ['exchange'],
    segment: ['segment', 'instrument'],
    side: ['buy/sell', 'transaction type'],
    quantity: ['quantity', 'qty'],
    price: ['price', 'trade price'],
    id: ['trade id'],
    order: ['order id'],
  },
  required: ['date', 'time', 'symbol', 'side', 'quantity', 'price', 'id', 'order'],
  row: ({ get, opts }) =>
    indianFill({
      id: get('id'),
      symbol: get('symbol'),
      side: parseSide(get('side')),
      quantity: parsePositive(get('quantity'), 'quantity'),
      price: parsePrice(get('price')),
      executedAt: parseDateTime(get('date'), { ...opts, order: 'DMY' }, get('time')),
      exchange: get('exchange'),
      segmentHint: get('segment'),
    }),
});

/** Dhan → Statements → Trade history. Rows that did not trade are skipped. */
export const dhan = defineImporter({
  id: 'dhan',
  label: 'Dhan (trade history)',
  hint: 'Statements → Trade history → download.',
  columns: {
    date: ['date'],
    time: ['time'],
    symbol: ['name', 'symbol'],
    side: ['buy/sell', 'transaction type'],
    exchange: ['exchange'],
    segment: ['segment'],
    quantity: ['quantity/lot', 'quantity'],
    price: ['trade price', 'price'],
    value: ['trade value'],
    status: ['status'],
  },
  required: ['date', 'time', 'symbol', 'side', 'quantity', 'price', 'value'],
  row: ({ get, opts }) => {
    const status = get('status').toLowerCase();
    if (status && !['traded', 'executed', 'complete', 'completed'].includes(status)) return null;
    return indianFill({
      symbol: get('symbol'),
      side: parseSide(get('side')),
      quantity: parsePositive(get('quantity'), 'quantity'),
      price: parsePrice(get('price')),
      executedAt: parseDateTime(get('date'), { ...opts, order: 'DMY' }, get('time')),
      exchange: get('exchange'),
      segmentHint: get('segment'),
    });
  },
});

/**
 * Groww → Profile → Reports → Transactions → Stocks order history (XLSX).
 * One row per order with the order's total **Value**, not a price, so
 * price = value ÷ quantity. Only executed orders are fills.
 */
export const groww = defineImporter({
  id: 'groww',
  label: 'Groww (stocks order history)',
  hint: 'Profile → Reports → Transactions → Stocks order history → download.',
  columns: {
    name: ['stock name'],
    symbol: ['symbol'],
    isin: ['isin'],
    side: ['type'],
    quantity: ['quantity'],
    value: ['value'],
    exchange: ['exchange'],
    id: ['exchange order id'],
    time: ['execution date and time'],
    status: ['order status'],
  },
  required: ['symbol', 'isin', 'side', 'quantity', 'value', 'id', 'time', 'status'],
  row: ({ get, opts }) => {
    if (get('status').toLowerCase() !== 'executed') return null; // cancelled, rejected, failed …
    const quantity = parsePositive(get('quantity'), 'quantity');
    const value = parsePrice(get('value'));
    return indianFill({
      id: get('id'),
      symbol: get('symbol'),
      side: parseSide(get('side')),
      quantity,
      price: priceFromValue(value, quantity),
      executedAt: parseDateTime(get('time'), { ...opts, order: 'DMY' }),
      exchange: get('exchange'),
    });
  },
});

/** Per-unit price from an order total, to the storage scale (10 dp). */
export function priceFromValue(value: string, quantity: string): string {
  return roundTo(money(value).dividedBy(quantity), 10).toString();
}

/**
 * A fill from an Indian broker's API (Kite, Upstox) as an import row. The key
 * matches the file importer's (`zerodha:id:<trade id>`), so a synced fill and the
 * same fill in a later tradebook upload dedupe against each other. The product
 * (CNC = delivery, MIS = intraday) decides the equity charges segment.
 */
export function indianFillFromApi(
  broker: string,
  f: {
    id: string;
    symbol: string;
    side: 'BUY' | 'SELL';
    quantity: string;
    price: string;
    executedAt: Date;
    exchange: string;
    product: string;
  },
): ImportedExecution {
  const fill = indianFill({
    id: f.id,
    symbol: f.symbol,
    side: f.side,
    quantity: parsePositive(f.quantity, 'quantity'),
    price: parsePrice(f.price),
    executedAt: f.executedAt,
    exchange: f.exchange,
    segmentHint: /FO|NFO|BFO/i.test(f.exchange) ? 'FO' : '',
  });
  // The API knows the product, so no inference is needed.
  const product = f.product.toUpperCase() === 'CNC' ? 'DELIVERY' : 'INTRADAY';
  const fees = indianFillFee(
    fill.indianCharges!,
    product,
    fill.side,
    money(fill.quantity).times(fill.price),
  );
  return {
    externalId: `${broker}:id:${f.id}`,
    symbol: fill.symbol,
    side: fill.side,
    quantity: fill.quantity,
    price: fill.price,
    fees: fees.toString(),
    executedAt: fill.executedAt,
    assetClass: fill.assetClass ?? 'EQUITY',
    multiplier: fill.multiplier ?? '1',
    legGroup: null,
  };
}
