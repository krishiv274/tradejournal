import type { BuiltTrade } from './aggregate.js';
import { sumMoney, type Money } from './money.js';

/** Several legs (e.g. both sides of a spread) reported as one position. */
export interface MultiLegPosition {
  legGroup: string;
  legs: BuiltTrade[];
  symbols: string[];
  openedAt: Date;
  /** Null while any leg is still open. */
  closedAt: Date | null;
  isOpen: boolean;
  fees: Money;
  grossPnl: Money;
  netPnl: Money;
}

/**
 * Groups trades whose opening execution carried the same `legGroup`. P&L and
 * fees are sums over legs; the position opens with its first leg and closes with
 * its last (docs/METRICS.md › Multi-leg positions).
 */
export function groupLegs(trades: readonly BuiltTrade[]): {
  singles: BuiltTrade[];
  groups: MultiLegPosition[];
} {
  const singles: BuiltTrade[] = [];
  const byGroup = new Map<string, BuiltTrade[]>();
  for (const t of trades) {
    if (t.legGroup === null) singles.push(t);
    else byGroup.set(t.legGroup, [...(byGroup.get(t.legGroup) ?? []), t]);
  }

  const groups = [...byGroup.entries()].map(([legGroup, legs]): MultiLegPosition => {
    const isOpen = legs.some((l) => l.isOpen);
    const closes = legs.map((l) => l.closedAt?.getTime() ?? 0);
    return {
      legGroup,
      legs,
      symbols: [...new Set(legs.map((l) => l.symbol))].sort(),
      openedAt: new Date(Math.min(...legs.map((l) => l.openedAt.getTime()))),
      closedAt: isOpen ? null : new Date(Math.max(...closes)),
      isOpen,
      fees: sumMoney(legs.map((l) => l.fees)),
      grossPnl: sumMoney(legs.map((l) => l.grossPnl)),
      netPnl: sumMoney(legs.map((l) => l.netPnl)),
    };
  });

  groups.sort((a, b) => a.openedAt.getTime() - b.openedAt.getTime());
  return { singles, groups };
}
