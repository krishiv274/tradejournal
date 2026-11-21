import { money, type DecimalInput, type Money } from './money.js';
import type { PositionSide } from './pnl.js';

/** Display units a trade's result can be shown in. */
export type DisplayUnit = 'currency' | 'percent' | 'r' | 'points' | 'ticks' | 'pips';

/**
 * Pip size for an FX pair: 0.01 when JPY is the quote currency, else 0.0001.
 * Accepts "USDJPY", "USD/JPY", "eurusd".
 */
export function pipSize(symbol: string): Money {
  const s = symbol.replace(/[^A-Za-z]/g, '').toUpperCase();
  return money(s.endsWith('JPY') ? '0.01' : '0.0001');
}

export interface UnitInput {
  side: PositionSide;
  entryPrice: DecimalInput;
  exitPrice: DecimalInput;
  netPnl: Money;
  initialRisk?: DecimalInput | null | undefined;
  /** Account balance the % is measured against. */
  balance?: DecimalInput | null | undefined;
  tickSize?: DecimalInput | null | undefined;
  pipSize?: DecimalInput | null | undefined;
}

export type UnitValues = Record<DisplayUnit, Money | null>;

/**
 * One trade's result in every display unit (docs/METRICS.md › Display units).
 * points = favourable price move per unit; ticks/pips divide points by the size;
 * % is net P&L over the balance; R is net P&L over the planned risk.
 */
export function toUnits(input: UnitInput): UnitValues {
  const direction = input.side === 'LONG' ? 1 : -1;
  const points = money(input.exitPrice).minus(money(input.entryPrice)).times(direction);
  const positive = (v: DecimalInput | null | undefined) => {
    if (v === null || v === undefined) return null;
    const d = money(v);
    return d.gt(0) ? d : null;
  };
  const risk = positive(input.initialRisk);
  const balance = positive(input.balance);
  const tick = positive(input.tickSize);
  const pip = positive(input.pipSize);
  return {
    currency: input.netPnl,
    percent: balance ? input.netPnl.dividedBy(balance).times(100) : null,
    r: risk ? input.netPnl.dividedBy(risk) : null,
    points,
    ticks: tick ? points.dividedBy(tick) : null,
    pips: pip ? points.dividedBy(pip) : null,
  };
}
