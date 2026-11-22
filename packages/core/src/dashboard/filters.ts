import type { Money } from '../money.js';
import type { PositionSide } from '../pnl.js';
import type { TradeOutcome } from '../series.js';
import { localDate } from '../time.js';

export type AssetClass =
  'EQUITY' | 'FUTURE' | 'OPTION' | 'FOREX' | 'CRYPTO' | 'CFD' | 'INDEX' | 'OTHER';

/** A closed trade with everything the dashboard filters, groups and converts by. */
export interface DashboardTrade extends TradeOutcome {
  id: string;
  accountId: string;
  symbol: string;
  side: PositionSide;
  assetClass: AssetClass;
  /** Account currency (amounts are only ever summed within one currency). */
  currency: string;
  strategyId: string | null;
  tagIds: readonly string[];
  entryPrice: Money;
  exitPrice: Money;
  initialRisk?: Money | null | undefined;
  /** The account's starting balance: the base for the % unit. */
  accountBalance?: Money | null | undefined;
}

export type TradeResult = 'win' | 'loss' | 'breakeven';

/** Sentinel strategy id that matches trades with no strategy. */
export const NO_STRATEGY = 'none';

/** Every list filter is "any of"; an empty or missing list matches everything. */
export interface DashboardFilters {
  /** Inclusive local close date, YYYY-MM-DD, in the reporting time zone. */
  from?: string | undefined;
  /** Inclusive local close date, YYYY-MM-DD. */
  to?: string | undefined;
  accountIds?: readonly string[] | undefined;
  symbols?: readonly string[] | undefined;
  side?: PositionSide | undefined;
  /** Strategy ids; `NO_STRATEGY` matches trades without one. */
  strategyIds?: readonly string[] | undefined;
  /** A trade matches when it carries at least one of these tags. */
  tagIds?: readonly string[] | undefined;
  results?: readonly TradeResult[] | undefined;
}

export function tradeResult(t: TradeOutcome): TradeResult {
  return t.netPnl.gt(0) ? 'win' : t.netPnl.lt(0) ? 'loss' : 'breakeven';
}

const any = <T>(list: readonly T[] | undefined): list is readonly T[] =>
  list !== undefined && list.length > 0;

/**
 * The trades matching every filter (docs/METRICS.md › Dashboard). Dates compare
 * the trade's close date in `timeZone`, the same day the calendar puts it on.
 */
export function filterTrades<T extends DashboardTrade>(
  trades: readonly T[],
  filters: DashboardFilters,
  timeZone: string,
): T[] {
  const symbols = any(filters.symbols)
    ? new Set(filters.symbols.map((s) => s.toUpperCase()))
    : null;
  return trades.filter((t) => {
    if (filters.from || filters.to) {
      const day = localDate(t.closedAt, timeZone);
      if (filters.from && day < filters.from) return false;
      if (filters.to && day > filters.to) return false;
    }
    if (any(filters.accountIds) && !filters.accountIds.includes(t.accountId)) return false;
    if (symbols && !symbols.has(t.symbol.toUpperCase())) return false;
    if (filters.side && t.side !== filters.side) return false;
    if (any(filters.strategyIds) && !filters.strategyIds.includes(t.strategyId ?? NO_STRATEGY)) {
      return false;
    }
    if (any(filters.tagIds) && !t.tagIds.some((id) => filters.tagIds!.includes(id))) return false;
    if (any(filters.results) && !filters.results.includes(tradeResult(t))) return false;
    return true;
  });
}
