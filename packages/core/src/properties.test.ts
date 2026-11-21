import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  buildTrades,
  cashFlowPnl,
  netPositions,
  type CostingMethod,
  type ExecutionInput,
} from './aggregate.js';
import { summarize } from './metrics.js';
import { money, sumMoney } from './money.js';
import { dailyPnl, equityCurve } from './series.js';

const METHODS: CostingMethod[] = ['FIFO', 'LIFO', 'WAVG'];
const cents = (n: number) => (n / 100).toFixed(2);

/** Random fills on two symbols with increasing timestamps (flips happen naturally). */
const fillsArb = fc
  .array(
    fc.record({
      symbol: fc.constantFrom('AAA', 'BBB'),
      side: fc.constantFrom<'BUY' | 'SELL'>('BUY', 'SELL'),
      qty: fc.integer({ min: 1, max: 20 }),
      priceCents: fc.integer({ min: 100, max: 1_000_000 }),
      feeCents: fc.integer({ min: 0, max: 500 }),
      gapMin: fc.integer({ min: 0, max: 600 }),
    }),
    { minLength: 1, maxLength: 40 },
  )
  .map((rows) => {
    let at = Date.UTC(2026, 2, 6, 14, 0);
    return rows.map((r, i): ExecutionInput => {
      at += r.gapMin * 60_000;
      return {
        id: `p${i}`,
        symbol: r.symbol,
        side: r.side,
        quantity: String(r.qty),
        price: cents(r.priceCents),
        fees: cents(r.feeCents),
        executedAt: new Date(at),
        multiplier: r.symbol === 'BBB' ? '25' : '1',
      };
    });
  });

/** Appends one closing fill per symbol so every position ends flat. */
function flatten(fills: ExecutionInput[]): ExecutionInput[] {
  const last = fills.at(-1)!.executedAt.getTime();
  const closers: ExecutionInput[] = [];
  for (const [symbol, qty] of netPositions(fills)) {
    if (qty.isZero()) continue;
    closers.push({
      id: `close-${symbol}`,
      symbol,
      side: qty.gt(0) ? 'SELL' : 'BUY',
      quantity: qty.abs().toString(),
      price: '50.00',
      fees: '1.00',
      executedAt: new Date(last + 60_000),
      multiplier: symbol === 'BBB' ? '25' : '1',
    });
  }
  return [...fills, ...closers];
}

const RUNS = { numRuns: 300 };

describe('trade engine properties', () => {
  it('Σ trade net P&L == cash-flow P&L for a flat book, under every method', () => {
    fc.assert(
      fc.property(fillsArb, (raw) => {
        const fills = flatten(raw);
        const expected = cashFlowPnl(fills);
        for (const method of METHODS) {
          const trades = buildTrades(fills, { method });
          expect(trades.every((t) => !t.isOpen)).toBe(true);
          expect(sumMoney(trades.map((t) => t.netPnl)).eq(expected)).toBe(true);
        }
      }),
      RUNS,
    );
  });

  it('closed-trade P&L does not depend on the costing method', () => {
    fc.assert(
      fc.property(fillsArb, (raw) => {
        const fills = flatten(raw);
        const [fifo, lifo, wavg] = METHODS.map((method) => buildTrades(fills, { method }));
        expect(fifo!.length).toBe(lifo!.length);
        fifo!.forEach((t, i) => {
          expect(t.grossPnl.eq(lifo![i]!.grossPnl)).toBe(true);
          expect(t.grossPnl.eq(wavg![i]!.grossPnl)).toBe(true);
        });
      }),
      RUNS,
    );
  });

  it('allocates every execution quantity and fee exactly once', () => {
    fc.assert(
      fc.property(fillsArb, fc.constantFrom(...METHODS), (fills, method) => {
        const trades = buildTrades(fills, { method });
        const allocated = new Map<
          string,
          { qty: ReturnType<typeof money>; fees: ReturnType<typeof money> }
        >();
        for (const f of trades.flatMap((t) => t.fills)) {
          const cur = allocated.get(f.executionId) ?? { qty: money('0'), fees: money('0') };
          allocated.set(f.executionId, {
            qty: cur.qty.plus(f.quantity),
            fees: cur.fees.plus(f.fees),
          });
        }
        for (const e of fills) {
          const a = allocated.get(e.id)!;
          expect(a.qty.eq(money(e.quantity))).toBe(true);
          expect(a.fees.eq(money(e.fees!))).toBe(true);
        }
      }),
      RUNS,
    );
  });

  it('open trades hold exactly the net position', () => {
    fc.assert(
      fc.property(fillsArb, fc.constantFrom(...METHODS), (fills, method) => {
        const open = buildTrades(fills, { method }).filter((t) => t.isOpen);
        for (const [symbol, qty] of netPositions(fills)) {
          const trade = open.find((t) => t.symbol === symbol);
          if (qty.isZero()) expect(trade).toBeUndefined();
          else {
            const signed = trade!.side === 'LONG' ? trade!.openQuantity : trade!.openQuantity.neg();
            expect(signed.eq(qty)).toBe(true);
          }
        }
      }),
      RUNS,
    );
  });

  it('daily P&L, equity curve and summary all agree on the total', () => {
    fc.assert(
      fc.property(
        fillsArb,
        fc.constantFrom('UTC', 'America/New_York', 'Asia/Kolkata'),
        (raw, tz) => {
          const outcomes = buildTrades(flatten(raw), { method: 'FIFO' }).map((t) => ({
            netPnl: t.netPnl,
            fees: t.fees,
            grossPnl: t.grossPnl,
            openedAt: t.openedAt,
            closedAt: t.closedAt!,
            quantity: t.quantity,
          }));
          const total = sumMoney(outcomes.map((o) => o.netPnl));
          const s = summarize(outcomes, { timeZone: tz });
          expect(s.netPnl.eq(total)).toBe(true);
          expect(s.grossPnl.minus(s.fees).eq(total)).toBe(true);
          expect(s.winners + s.losers + s.breakeven).toBe(s.totalTrades);
          expect(s.grossProfit.minus(s.grossLoss).eq(total)).toBe(true);
          expect(s.drawdown.max.gte(0)).toBe(true);
          expect(dailyPnl(outcomes, tz).at(-1)!.cumulative.eq(total)).toBe(true);
          expect(equityCurve(outcomes).at(-1)!.equity.eq(total)).toBe(true);
        },
      ),
      RUNS,
    );
  });
});
