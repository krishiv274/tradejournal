import { fileError, runRows, type AssetClassCode, type BrokerImporter } from './importer.js';
import {
  parseDateTime,
  parseDecimal,
  parseFee,
  parsePositive,
  parsePrice,
  parseSide,
  ValueError,
} from './parse.js';
import { columnIndex, toTable } from './table.js';

/** Which source column feeds each field. Values are header names from the file. */
export interface ColumnMapping {
  date: string;
  /** Separate time column, when the export splits date and time. */
  time?: string | undefined;
  symbol: string;
  /** Omit when quantity is signed (+ buy / − sell). */
  side?: string | undefined;
  quantity: string;
  price: string;
  fees?: string | undefined;
  /** Broker fill id, used as the dedupe key when present. */
  id?: string | undefined;
  multiplier?: string | undefined;
  assetClass?: string | undefined;
}

export const MAPPING_FIELDS = [
  'date',
  'time',
  'symbol',
  'side',
  'quantity',
  'price',
  'fees',
  'id',
  'multiplier',
  'assetClass',
] as const satisfies readonly (keyof ColumnMapping)[];

/** Header aliases used to pre-fill the mapping form. */
const ALIASES: Record<keyof ColumnMapping, readonly string[]> = {
  date: [
    'datetime',
    'date/time',
    'date',
    'trade date',
    'time',
    'timestamp',
    'exec time',
    'executed at',
    'order_execution_time',
    'trade_date',
  ],
  time: ['time', 'trade time', 'exec time'],
  symbol: [
    'symbol',
    'ticker',
    'instrument',
    'contract',
    'scrip',
    'scrip name',
    'item',
    'tradingsymbol',
    'pair',
    'market',
    'asset',
    'name',
  ],
  side: [
    'side',
    'buy/sell',
    'b/s',
    'action',
    'type',
    'trade_type',
    'transaction type',
    'direction',
  ],
  quantity: [
    'quantity',
    'qty',
    'shares',
    'volume',
    'size',
    'lots',
    'filled qty',
    'executed',
    'filled',
  ],
  price: [
    'price',
    'trade price',
    'fill price',
    'avg price',
    'execution price',
    't. price',
    'tradeprice',
    'rate',
  ],
  fees: ['fees', 'commission', 'comm', 'comm/fee', 'charges', 'brokerage', 'fee'],
  id: [
    'trade id',
    'trade_id',
    'fill id',
    'execution id',
    'exec id',
    'deal',
    'ticket',
    'tradeid',
    'id',
  ],
  multiplier: ['multiplier', 'lot size', 'contract size', 'point value'],
  assetClass: ['asset class', 'assetclass', 'instrument type', 'security type', 'segment'],
};

/** Best-guess mapping from a header row (each source column used at most once). */
export function suggestMapping(header: string[]): Partial<ColumnMapping> {
  const used = new Set<number>();
  const out: Partial<ColumnMapping> = {};
  for (const field of MAPPING_FIELDS) {
    const i = columnIndex(
      header.map((h, idx) => (used.has(idx) ? '\u0000' : h)),
      ALIASES[field],
    );
    if (i >= 0) {
      used.add(i);
      out[field] = header[i];
    }
  }
  // A combined date+time column was matched as "date"; don't reuse it as "time".
  if (out.time && out.time === out.date) delete out.time;
  return out;
}

const ASSET_CLASSES: Record<string, AssetClassCode> = {
  stk: 'EQUITY',
  stock: 'EQUITY',
  equity: 'EQUITY',
  eq: 'EQUITY',
  fut: 'FUTURE',
  future: 'FUTURE',
  futures: 'FUTURE',
  opt: 'OPTION',
  option: 'OPTION',
  options: 'OPTION',
  fx: 'FOREX',
  forex: 'FOREX',
  cash: 'FOREX',
  crypto: 'CRYPTO',
  cfd: 'CFD',
  index: 'INDEX',
};

/** The Generic CSV importer: any file, driven by a user-confirmed column mapping. */
export function genericImporter(mapping: ColumnMapping): BrokerImporter {
  const requiredKeys = ['date', 'symbol', 'quantity', 'price'] as const;
  return {
    id: 'generic',
    label: 'Generic CSV',
    hint: 'Any CSV or Excel sheet with one row per fill: you map the columns.',
    matches: () => false, // never auto-detected; chosen with a mapping
    parse(sheet, opts) {
      const table = toTable(sheet);
      const index = (name?: string) => (name ? columnIndex(table.header, [name]) : -1);
      const cols = {
        date: index(mapping.date),
        time: index(mapping.time),
        symbol: index(mapping.symbol),
        side: index(mapping.side),
        quantity: index(mapping.quantity),
        price: index(mapping.price),
        fees: index(mapping.fees),
        id: index(mapping.id),
        multiplier: index(mapping.multiplier),
        assetClass: index(mapping.assetClass),
      };
      const missing = requiredKeys.filter((k) => cols[k] < 0);
      if (missing.length) {
        return fileError(
          'generic',
          `Mapped column(s) not found in the file: ${missing.join(', ')}`,
        );
      }
      return runRows(
        'generic',
        table,
        opts,
        (cells, column) => {
          const i = cols[column as keyof typeof cols];
          return i === undefined || i < 0 ? '' : (cells[i] ?? '');
        },
        ({ get }) => {
          const qty = parseDecimal(get('quantity'), 'quantity');
          const signed = qty.startsWith('-');
          const side = get('side') ? parseSide(get('side')) : signed ? 'SELL' : 'BUY';
          const quantity = parsePositive(signed ? qty.slice(1) : qty, 'quantity');
          const fees = parseFee(get('fees'));
          const klass = get('assetClass').toLowerCase();
          if (klass && !ASSET_CLASSES[klass])
            throw new ValueError(`unknown asset class "${get('assetClass')}"`);
          return {
            id: get('id') || undefined,
            symbol: get('symbol').toUpperCase(),
            side,
            quantity,
            price: parsePrice(get('price')),
            fees,
            executedAt: parseDateTime(get('date'), opts, get('time')),
            multiplier: get('multiplier') ? parsePositive(get('multiplier'), 'multiplier') : '1',
            assetClass: klass ? ASSET_CLASSES[klass] : 'EQUITY',
          };
        },
      );
    },
  };
}
