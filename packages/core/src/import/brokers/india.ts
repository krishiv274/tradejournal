import { indianCharges, type IndianSegment } from '../../charges.js';
import { money } from '../../money.js';
import {
  defineImporter,
  type AssetClassCode,
  type ImportedExecution,
  type ImportOptions,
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
): { assetClass: AssetClassCode; segment: (opts: ImportOptions) => IndianSegment } {
  const s = symbol.toUpperCase().replace(/\s+/g, '');
  const hint = segmentHint.toUpperCase();
  if (/FUT$/.test(s) || /FUT/.test(hint)) return { assetClass: 'FUTURE', segment: () => 'FUTURES' };
  if (/\d(CE|PE)$/.test(s) || /OPT|CE$|PE$/.test(hint))
    return { assetClass: 'OPTION', segment: () => 'OPTIONS' };
  return {
    assetClass: 'EQUITY',
    segment: (opts) => (opts.equityProduct === 'DELIVERY' ? 'EQUITY_DELIVERY' : 'EQUITY_INTRADAY'),
  };
}

export function indianFill(
  opts: ImportOptions,
  f: {
    id?: string | undefined;
    symbol: string;
    side: 'BUY' | 'SELL';
    quantity: string;
    price: string;
    executedAt: Date;
    exchange?: string;
    segmentHint?: string;
  },
): ParsedFill {
  // Angel One appends the series (SBIN-EQ); the journal keys on the bare symbol.
  const symbol = f.symbol
    .toUpperCase()
    .replace(/\s+/g, '')
    .replace(/-(EQ|BE|BZ)$/, '');
  const inst = indianInstrument(symbol, f.segmentHint);
  const value = money(f.quantity).times(f.price);
  const charges = indianCharges({
    segment: inst.segment(opts),
    exchange:
      f.exchange?.toUpperCase().startsWith('BSE') || f.exchange?.toUpperCase() === 'BFO'
        ? 'BSE'
        : 'NSE',
    buyValue: f.side === 'BUY' ? value : '0',
    sellValue: f.side === 'SELL' ? value : '0',
  });
  return {
    id: f.id,
    symbol,
    side: f.side,
    quantity: f.quantity,
    price: f.price,
    fees: charges.total.toString(),
    executedAt: f.executedAt,
    assetClass: inst.assetClass,
    multiplier: '1',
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
    indianFill(opts, {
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
    indianFill(opts, {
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
    indianFill(opts, {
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
    return indianFill(opts, {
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
  const fill = indianFill(
    { timeZone: 'UTC', equityProduct: f.product.toUpperCase() === 'CNC' ? 'DELIVERY' : 'INTRADAY' },
    {
      id: f.id,
      symbol: f.symbol,
      side: f.side,
      quantity: parsePositive(f.quantity, 'quantity'),
      price: parsePrice(f.price),
      executedAt: f.executedAt,
      exchange: f.exchange,
      segmentHint: /FO|NFO|BFO/i.test(f.exchange) ? 'FO' : '',
    },
  );
  return {
    externalId: `${broker}:id:${f.id}`,
    symbol: fill.symbol,
    side: fill.side,
    quantity: fill.quantity,
    price: fill.price,
    fees: fill.fees ?? '0',
    executedAt: fill.executedAt,
    assetClass: fill.assetClass ?? 'EQUITY',
    multiplier: fill.multiplier ?? '1',
    legGroup: null,
  };
}
