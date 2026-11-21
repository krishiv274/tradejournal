import { D, money, roundTo, ZERO, type DecimalInput, type Money } from './money.js';

/** Decimal places fee splits are rounded to: the precision of numeric(28,10) columns. */
export const FEE_DECIMALS = 10;
import type { PositionSide } from './pnl.js';

export type ExecutionSide = 'BUY' | 'SELL';
/** How exits are matched to open lots (only matters while a position is partially closed). */
export type CostingMethod = 'FIFO' | 'LIFO' | 'WAVG';

export interface ExecutionInput {
  id: string;
  symbol: string;
  side: ExecutionSide;
  /** Positive quantity (shares, contracts, lots). */
  quantity: DecimalInput;
  price: DecimalInput;
  /** Total fees for this fill, as a positive cost. */
  fees?: DecimalInput | undefined;
  executedAt: Date;
  /** Contract multiplier / lot size. Must be the same for every fill of a position. */
  multiplier?: DecimalInput | undefined;
  /** Legs of one multi-leg order (spread, straddle …) share a group id. */
  legGroup?: string | null | undefined;
}

export interface TradeFill {
  executionId: string;
  role: 'ENTRY' | 'EXIT';
  /** Portion of the execution that belongs to this trade (a flip splits one fill in two). */
  quantity: Money;
  price: Money;
  /** Fees allocated to this portion, pro rata by quantity. */
  fees: Money;
  at: Date;
  /** Realized gross P&L of this exit under the costing method; 0 for entries. */
  realizedGross: Money;
}

export interface BuiltTrade {
  symbol: string;
  side: PositionSide;
  multiplier: Money;
  legGroup: string | null;
  openedAt: Date;
  closedAt: Date | null;
  isOpen: boolean;
  /** Total quantity opened over the trade's life (scale-ins included). */
  quantity: Money;
  /** Quantity still open (0 once closed). */
  openQuantity: Money;
  /** Largest absolute position held. */
  maxPosition: Money;
  avgEntry: Money;
  avgExit: Money | null;
  fees: Money;
  /** Realized gross P&L (all of it once closed; partial exits only while open). */
  grossPnl: Money;
  /** grossPnl − all fees charged so far. */
  netPnl: Money;
  fills: TradeFill[];
  /** First entry execution: a stable identity for the trade across rebuilds. */
  firstExecutionId: string;
}

interface Lot {
  quantity: Money;
  /** Σ quantity × entry price of the lot. */
  cost: Money;
}

interface Draft {
  symbol: string;
  direction: 1 | -1;
  multiplier: Money;
  legGroup: string | null;
  openedAt: Date;
  lots: Lot[];
  openQuantity: Money;
  maxPosition: Money;
  entryQty: Money;
  entryNotional: Money;
  exitQty: Money;
  exitNotional: Money;
  fees: Money;
  gross: Money;
  fills: TradeFill[];
}

interface NormalizedExecution {
  id: string;
  symbol: string;
  signedQty: Money;
  quantity: Money;
  price: Money;
  fees: Money;
  at: Date;
  multiplier: Money;
  legGroup: string | null;
}

function normalize(e: ExecutionInput): NormalizedExecution {
  const quantity = money(e.quantity);
  const price = money(e.price);
  const fees = money(e.fees ?? '0');
  const multiplier = money(e.multiplier ?? '1');
  if (quantity.lte(0)) throw new RangeError(`execution ${e.id}: quantity must be positive`);
  if (price.isNeg()) throw new RangeError(`execution ${e.id}: price must not be negative`);
  if (fees.isNeg()) throw new RangeError(`execution ${e.id}: fees must not be negative`);
  if (multiplier.lte(0)) throw new RangeError(`execution ${e.id}: multiplier must be positive`);
  if (Number.isNaN(e.executedAt.getTime())) throw new RangeError(`execution ${e.id}: invalid date`);
  return {
    id: e.id,
    symbol: e.symbol,
    signedQty: e.side === 'BUY' ? quantity : quantity.neg(),
    quantity,
    price,
    fees,
    at: e.executedAt,
    multiplier,
    legGroup: e.legGroup ?? null,
  };
}

/**
 * Removes `qty` from the lots per the costing method and returns its cost (Σ qty ×
 * entry price). FIFO/LIFO slices are exact. WAVG keeps one pooled lot; a partial
 * exit takes its pro-rata share of the pooled cost rounded to 10 dp, and the final
 * exit takes whatever cost remains, so a closed trade's total is always exact.
 */
function takeCost(lots: Lot[], qty: Money, method: CostingMethod): Money {
  let cost: Money = ZERO;
  let remaining = qty;
  while (remaining.gt(0)) {
    const index = method === 'LIFO' ? lots.length - 1 : 0;
    const lot = lots[index]!;
    if (lot.quantity.lte(remaining)) {
      cost = cost.plus(lot.cost);
      remaining = remaining.minus(lot.quantity);
      lots.splice(index, 1);
      continue;
    }
    const part =
      method === 'WAVG'
        ? roundTo(lot.cost.times(remaining).dividedBy(lot.quantity), FEE_DECIMALS)
        : lot.cost.dividedBy(lot.quantity).times(remaining);
    cost = cost.plus(part);
    lots[index] = { quantity: lot.quantity.minus(remaining), cost: lot.cost.minus(part) };
    remaining = ZERO;
  }
  return cost;
}

function minMoney(a: Money, b: Money): Money {
  return a.lte(b) ? a : b;
}

function addLot(draft: Draft, quantity: Money, price: Money, method: CostingMethod): void {
  const cost = quantity.times(price);
  if (method === 'WAVG' && draft.lots.length > 0) {
    const lot = draft.lots[0]!;
    draft.lots[0] = { quantity: lot.quantity.plus(quantity), cost: lot.cost.plus(cost) };
  } else {
    draft.lots.push({ quantity, cost });
  }
}

function openDraft(
  e: NormalizedExecution,
  quantity: Money,
  fees: Money,
  method: CostingMethod,
): Draft {
  const draft: Draft = {
    symbol: e.symbol,
    direction: e.signedQty.gt(0) ? 1 : -1,
    multiplier: e.multiplier,
    legGroup: e.legGroup,
    openedAt: e.at,
    lots: [],
    openQuantity: ZERO,
    maxPosition: ZERO,
    entryQty: ZERO,
    entryNotional: ZERO,
    exitQty: ZERO,
    exitNotional: ZERO,
    fees: ZERO,
    gross: ZERO,
    fills: [],
  };
  addEntry(draft, e, quantity, fees, method);
  return draft;
}

function addEntry(
  draft: Draft,
  e: NormalizedExecution,
  quantity: Money,
  fees: Money,
  method: CostingMethod,
): void {
  addLot(draft, quantity, e.price, method);
  draft.openQuantity = draft.openQuantity.plus(quantity);
  if (draft.openQuantity.gt(draft.maxPosition)) draft.maxPosition = draft.openQuantity;
  draft.entryQty = draft.entryQty.plus(quantity);
  draft.entryNotional = draft.entryNotional.plus(quantity.times(e.price));
  draft.fees = draft.fees.plus(fees);
  draft.fills.push({
    executionId: e.id,
    role: 'ENTRY',
    quantity,
    price: e.price,
    fees,
    at: e.at,
    realizedGross: ZERO,
  });
}

function addExit(
  draft: Draft,
  e: NormalizedExecution,
  quantity: Money,
  fees: Money,
  method: CostingMethod,
): void {
  const cost = takeCost(draft.lots, quantity, method);
  const realized = e.price
    .times(quantity)
    .minus(cost)
    .times(draft.multiplier)
    .times(draft.direction);
  draft.openQuantity = draft.openQuantity.minus(quantity);
  draft.exitQty = draft.exitQty.plus(quantity);
  draft.exitNotional = draft.exitNotional.plus(quantity.times(e.price));
  draft.fees = draft.fees.plus(fees);
  draft.gross = draft.gross.plus(realized);
  draft.fills.push({
    executionId: e.id,
    role: 'EXIT',
    quantity,
    price: e.price,
    fees,
    at: e.at,
    realizedGross: realized,
  });
}

function finish(draft: Draft, closedAt: Date | null): BuiltTrade {
  return {
    symbol: draft.symbol,
    side: draft.direction === 1 ? 'LONG' : 'SHORT',
    multiplier: draft.multiplier,
    legGroup: draft.legGroup,
    openedAt: draft.openedAt,
    closedAt,
    isOpen: closedAt === null,
    quantity: draft.entryQty,
    openQuantity: draft.openQuantity,
    maxPosition: draft.maxPosition,
    avgEntry: draft.entryNotional.dividedBy(draft.entryQty),
    avgExit: draft.exitQty.isZero() ? null : draft.exitNotional.dividedBy(draft.exitQty),
    fees: draft.fees,
    grossPnl: draft.gross,
    netPnl: draft.gross.minus(draft.fees),
    fills: draft.fills,
    firstExecutionId: draft.fills[0]!.executionId,
  };
}

/**
 * Aggregates raw executions into trades (docs/METRICS.md › Trade aggregation).
 *
 * A trade is one position lifecycle per symbol: it opens when the position leaves
 * zero and closes when it returns to zero. Same-direction fills scale in, opposite
 * fills scale out; a fill that crosses zero (a flip) closes the trade and opens a new
 * one in the other direction, with its fees split pro rata. Exits are matched to open
 * lots by `method`. Executions are processed by time, ties in input order.
 */
export function buildTrades(
  executions: readonly ExecutionInput[],
  opts: { method: CostingMethod },
): BuiltTrade[] {
  const ordered = executions
    .map((e, index) => ({ e: normalize(e), index }))
    .sort((a, b) => a.e.at.getTime() - b.e.at.getTime() || a.index - b.index)
    .map((x) => x.e);

  const open = new Map<string, Draft>();
  const trades: BuiltTrade[] = [];

  for (const e of ordered) {
    const draft = open.get(e.symbol);

    if (!draft) {
      open.set(e.symbol, openDraft(e, e.quantity, e.fees, opts.method));
      continue;
    }
    if (!e.multiplier.eq(draft.multiplier)) {
      throw new RangeError(
        `execution ${e.id}: multiplier ${e.multiplier.toString()} differs from the open ` +
          `${e.symbol} position (${draft.multiplier.toString()})`,
      );
    }

    const sameDirection = e.signedQty.gt(0) === (draft.direction === 1);
    if (sameDirection) {
      addEntry(draft, e, e.quantity, e.fees, opts.method);
      continue;
    }

    const closing = minMoney(e.quantity, draft.openQuantity);
    const remainder = e.quantity.minus(closing);
    // Pro-rata split rounded to the storage precision (10 dp, numeric(28,10)); the
    // opening part takes the exact remainder, so the two parts always sum to the fee.
    const closingFees = remainder.isZero()
      ? e.fees
      : roundTo(e.fees.times(closing).dividedBy(e.quantity), FEE_DECIMALS);
    addExit(draft, e, closing, closingFees, opts.method);

    if (draft.openQuantity.isZero()) {
      trades.push(finish(draft, e.at));
      open.delete(e.symbol);
      if (remainder.gt(0)) {
        open.set(e.symbol, openDraft(e, remainder, e.fees.minus(closingFees), opts.method));
      }
    }
  }

  for (const draft of open.values()) trades.push(finish(draft, null));

  return trades.sort(
    (a, b) => a.openedAt.getTime() - b.openedAt.getTime() || a.symbol.localeCompare(b.symbol),
  );
}

/** Net signed position per symbol after all executions (BUY +, SELL −). */
export function netPositions(executions: readonly ExecutionInput[]): Map<string, Money> {
  const positions = new Map<string, Money>();
  for (const raw of executions) {
    const e = normalize(raw);
    positions.set(e.symbol, (positions.get(e.symbol) ?? ZERO).plus(e.signedQty));
  }
  return positions;
}

/**
 * Cash-flow P&L: Σ sell proceeds − Σ buy cost − Σ fees, times multiplier. For a
 * flat book this equals the sum of all trades' net P&L, whatever the costing method.
 */
export function cashFlowPnl(executions: readonly ExecutionInput[]): Money {
  let total: Money = new D(0);
  for (const raw of executions) {
    const e = normalize(raw);
    total = total.minus(e.signedQty.times(e.price).times(e.multiplier)).minus(e.fees);
  }
  return total;
}
