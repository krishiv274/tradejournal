import { money, type Money } from '../money.js';
import { pipSize, toUnits, type DisplayUnit } from '../units.js';
import type { DashboardTrade } from './filters.js';

/**
 * Minimum price increments of common futures roots (CME/CBOT/NYMEX/COMEX), keyed by
 * root symbol. Micros share their parent's tick.
 */
const FUTURES_TICKS: Record<string, string> = {
  ES: '0.25',
  MES: '0.25',
  NQ: '0.25',
  MNQ: '0.25',
  YM: '1',
  MYM: '1',
  RTY: '0.1',
  M2K: '0.1',
  CL: '0.01',
  MCL: '0.01',
  NG: '0.001',
  GC: '0.1',
  MGC: '0.1',
  SI: '0.005',
  HG: '0.0005',
  ZB: '0.03125',
  ZN: '0.015625',
  ZF: '0.0078125',
  ZC: '0.25',
  ZS: '0.25',
  ZW: '0.25',
  '6E': '0.00005',
  '6J': '0.0000005',
  '6B': '0.0001',
};

/** Futures root: "ESZ6" → "ES", "MNQH27" → "MNQ", "/ES" → "ES", "CL 12-26" → "CL". */
function futuresRoot(symbol: string): string {
  const s =
    symbol
      .replace(/^\//, '')
      .toUpperCase()
      .split(/[\s.:-]/)[0] ?? '';
  const m = /^([A-Z0-9]{1,3}?)[FGHJKMNQUVXZ]\d{1,2}$/.exec(s);
  return m?.[1] ?? s;
}

/**
 * Tick size for a trade, or null when it is not known (the trade then has no tick value
 * rather than a wrong one). Indian exchanges tick at ₹0.05, US/other cash equities and
 * options at 0.01, FX and crypto have no exchange tick.
 */
export function tickSizeFor(
  t: Pick<DashboardTrade, 'symbol' | 'assetClass' | 'currency'>,
): Money | null {
  if (t.assetClass === 'FOREX' || t.assetClass === 'CRYPTO') return null;
  if (t.currency === 'INR') return money('0.05');
  if (t.assetClass === 'FUTURE') {
    const tick = FUTURES_TICKS[futuresRoot(t.symbol)];
    return tick ? money(tick) : null;
  }
  if (t.assetClass === 'EQUITY' || t.assetClass === 'OPTION') return money('0.01');
  return null;
}

/** One trade's result in `unit`, or null when the unit has no reference value. */
export function tradeValue(t: DashboardTrade, unit: DisplayUnit): Money | null {
  if (unit === 'currency') return t.netPnl;
  if (unit === 'r' && t.rMultiple) return t.rMultiple;
  const values = toUnits({
    side: t.side,
    entryPrice: t.entryPrice,
    exitPrice: t.exitPrice,
    netPnl: t.netPnl,
    initialRisk: t.initialRisk,
    balance: t.accountBalance,
    tickSize: tickSizeFor(t),
    pipSize: t.assetClass === 'FOREX' ? pipSize(t.symbol) : null,
  });
  return values[unit];
}

/**
 * The trades re-expressed in `unit`: each trade's `netPnl` becomes its unit value
 * (and `rMultiple` is kept), so every series and bucket function works unchanged.
 * Trades without a value in that unit are dropped and counted.
 */
export function inUnit<T extends DashboardTrade>(
  trades: readonly T[],
  unit: DisplayUnit,
): { trades: T[]; excluded: number } {
  if (unit === 'currency') return { trades: [...trades], excluded: 0 };
  const out: T[] = [];
  for (const t of trades) {
    const v = tradeValue(t, unit);
    if (v) out.push({ ...t, netPnl: v, grossPnl: undefined, fees: undefined });
  }
  return { trades: out, excluded: trades.length - out.length };
}
