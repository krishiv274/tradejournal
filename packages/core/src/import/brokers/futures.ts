import { defineImporter, type ImportOptions } from '../importer.js';
import {
  parseDateTime,
  parseFee,
  parsePositive,
  parsePrice,
  parseSide,
  ValueError,
} from '../parse.js';

/** Dollar value of one point for common CME/CBOT/NYMEX/COMEX contracts. */
export const FUTURES_POINT_VALUE: Record<string, string> = {
  ES: '50',
  MES: '5',
  NQ: '20',
  MNQ: '2',
  YM: '5',
  MYM: '0.5',
  RTY: '50',
  M2K: '5',
  CL: '1000',
  MCL: '100',
  NG: '10000',
  GC: '100',
  MGC: '10',
  SI: '5000',
  HG: '25000',
  ZB: '1000',
  ZN: '1000',
  ZF: '1000',
  ZT: '2000',
  '6E': '125000',
  '6J': '12500000',
  '6B': '62500',
};

/** "ES 12-26" (NinjaTrader) or "ESZ6"/"MNQH27" (Tradovate) → "ES" / "MNQ". */
export function futuresRoot(contract: string): string {
  const s = contract.toUpperCase().trim();
  const ninja = s.match(/^([A-Z0-9]+)\s+\d{2}-\d{2}$/);
  if (ninja) return ninja[1]!;
  const cme = s.match(/^([A-Z0-9]{1,4}?)[FGHJKMNQUVXZ]\d{1,2}$/);
  return cme ? cme[1]! : s;
}

export function pointValue(contract: string, opts: ImportOptions): string {
  const root = futuresRoot(contract);
  const value =
    opts.multipliers?.[root] ?? opts.multipliers?.[contract] ?? FUTURES_POINT_VALUE[root];
  if (!value) {
    throw new ValueError(`unknown contract "${contract}": set its point value in import options`);
  }
  return value;
}

/** NinjaTrader 8 → Control Center → Executions tab → right-click → Export. */
export const ninjaTrader = defineImporter({
  id: 'ninjatrader',
  label: 'NinjaTrader (executions)',
  hint: 'Control Center → Executions → right-click → Export (CSV).',
  columns: {
    instrument: ['instrument'],
    action: ['action'],
    quantity: ['quantity'],
    price: ['price'],
    time: ['time'],
    id: ['id', 'execution id'],
    ex: ['e/x'],
    commission: ['commission'],
  },
  required: ['instrument', 'action', 'quantity', 'price', 'time', 'ex'],
  row: ({ get, opts }) => ({
    id: get('id') || undefined,
    symbol: get('instrument').toUpperCase(),
    side: parseSide(get('action')),
    quantity: parsePositive(get('quantity'), 'quantity'),
    price: parsePrice(get('price')),
    fees: parseFee(get('commission')),
    executedAt: parseDateTime(get('time'), { ...opts, order: 'MDY' }),
    assetClass: 'FUTURE',
    multiplier: pointValue(get('instrument'), opts),
  }),
});

/** Tradovate → Account → Reports → Fills (CSV). */
export const tradovate = defineImporter({
  id: 'tradovate',
  label: 'Tradovate (fills)',
  hint: 'Reports → Fills → export CSV.',
  columns: {
    id: ['fill id', 'fillid'],
    timestamp: ['timestamp'],
    side: ['b/s', 'buy/sell', 'action'],
    contract: ['contract'],
    quantity: ['quantity', 'qty', 'filled qty'],
    price: ['price', 'avg fill price'],
    commission: ['commission', 'fee'],
  },
  required: ['id', 'timestamp', 'side', 'contract', 'quantity', 'price'],
  row: ({ get, opts }) => ({
    id: get('id'),
    symbol: get('contract').toUpperCase(),
    side: parseSide(get('side')),
    quantity: parsePositive(get('quantity'), 'quantity'),
    price: parsePrice(get('price')),
    fees: parseFee(get('commission')),
    executedAt: parseDateTime(get('timestamp'), { ...opts, order: 'MDY' }),
    assetClass: 'FUTURE',
    multiplier: pointValue(get('contract'), opts),
  }),
});
