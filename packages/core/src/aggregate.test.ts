import { describe, expect, it } from 'vitest';
import {
  buildTrades,
  cashFlowPnl,
  netPositions,
  type CostingMethod,
  type ExecutionInput,
} from './aggregate.js';

const t = (minute: number) => new Date(Date.UTC(2026, 10, 2, 4, minute));
let seq = 0;
function ex(
  side: 'BUY' | 'SELL',
  quantity: string,
  price: string,
  minute: number,
  extra: Partial<ExecutionInput> = {},
): ExecutionInput {
  return {
    id: `e${++seq}`,
    symbol: 'INFY',
    side,
    quantity,
    price,
    executedAt: t(minute),
    ...extra,
  };
}

// Scale in twice, scale out twice (METRICS › Trade aggregation, worked example 1).
const scaleInOut = () => [
  ex('BUY', '100', '10', 0, { fees: '1' }),
  ex('BUY', '100', '12', 1, { fees: '1' }),
  ex('SELL', '150', '13', 2, { fees: '1.5' }),
  ex('SELL', '50', '11', 3, { fees: '0.5' }),
];

describe('buildTrades › scale in / scale out', () => {
  it.each<CostingMethod>(['FIFO', 'LIFO', 'WAVG'])(
    'a closed trade has the same totals under %s (METRICS worked example)',
    (method) => {
      const [trade, ...rest] = buildTrades(scaleInOut(), { method });
      expect(rest).toHaveLength(0);
      expect(trade).toMatchObject({ side: 'LONG', isOpen: false, symbol: 'INFY' });
      expect(trade!.quantity.toString()).toBe('200');
      expect(trade!.maxPosition.toString()).toBe('200');
      expect(trade!.openQuantity.toString()).toBe('0');
      expect(trade!.avgEntry.toString()).toBe('11');
      expect(trade!.avgExit!.toString()).toBe('12.5');
      expect(trade!.grossPnl.toString()).toBe('300');
      expect(trade!.fees.toString()).toBe('4');
      expect(trade!.netPnl.toString()).toBe('296');
      expect(trade!.closedAt).toEqual(t(3));
    },
  );

  it.each<[CostingMethod, string, string]>([
    ['FIFO', '350', '-50'],
    ['LIFO', '250', '50'],
    ['WAVG', '300', '0'],
  ])(
    '%s matches each exit to lots differently (METRICS worked example)',
    (method, first, second) => {
      const [trade] = buildTrades(scaleInOut(), { method });
      const exits = trade!.fills
        .filter((f) => f.role === 'EXIT')
        .map((f) => f.realizedGross.toString());
      expect(exits).toEqual([first, second]);
    },
  );

  it.each<[CostingMethod, string]>([
    ['FIFO', '350'],
    ['LIFO', '250'],
    ['WAVG', '300'],
  ])('an open position reports %s realized P&L so far', (method, realized) => {
    const [trade] = buildTrades(scaleInOut().slice(0, 3), { method });
    expect(trade!.isOpen).toBe(true);
    expect(trade!.closedAt).toBeNull();
    expect(trade!.openQuantity.toString()).toBe('50');
    expect(trade!.grossPnl.toString()).toBe(realized);
    expect(trade!.netPnl.toString()).toBe(String(Number(realized) - 3.5));
  });
});

describe('buildTrades › shorts and flips', () => {
  it('flips a short into a long and splits the flip fee pro rata (METRICS worked example)', () => {
    const lot = { symbol: 'NIFTY', multiplier: '75' };
    const trades = buildTrades(
      [
        ex('SELL', '2', '24510', 0, { ...lot, fees: '40' }),
        ex('BUY', '3', '24480.50', 5, { ...lot, fees: '60' }),
        ex('SELL', '1', '24500', 9, { ...lot, fees: '20' }),
      ],
      { method: 'FIFO' },
    );
    expect(trades).toHaveLength(2);
    const [short, long] = trades;

    expect(short).toMatchObject({ side: 'SHORT', isOpen: false });
    expect(short!.grossPnl.toString()).toBe('4425');
    expect(short!.fees.toString()).toBe('80');
    expect(short!.netPnl.toString()).toBe('4345');
    expect(short!.fills.map((f) => f.quantity.toString())).toEqual(['2', '2']);

    expect(long).toMatchObject({ side: 'LONG', isOpen: false });
    expect(long!.openedAt).toEqual(t(5));
    expect(long!.quantity.toString()).toBe('1');
    expect(long!.grossPnl.toString()).toBe('1462.5');
    expect(long!.fees.toString()).toBe('40');
    expect(long!.netPnl.toString()).toBe('1422.5');
    expect(long!.firstExecutionId).toBe(short!.fills[1]!.executionId);
  });

  it('keeps fee splits exact when the flip ratio does not divide evenly', () => {
    const trades = buildTrades(
      [ex('BUY', '1', '100', 0, { fees: '0' }), ex('SELL', '3', '101', 1, { fees: '1' })],
      { method: 'FIFO' },
    );
    const total = trades[0]!.fees.plus(trades[1]!.fees);
    expect(total.toString()).toBe('1');
    expect(trades[1]!.isOpen).toBe(true);
    expect(trades[1]!.side).toBe('SHORT');
  });
});

describe('buildTrades › ordering and symbols', () => {
  it('handles interleaved symbols as independent positions', () => {
    const trades = buildTrades(
      [
        ex('BUY', '10', '100', 0, { symbol: 'A' }),
        ex('SELL', '5', '50', 1, { symbol: 'B' }),
        ex('SELL', '10', '110', 2, { symbol: 'A' }),
        ex('BUY', '5', '45', 3, { symbol: 'B' }),
      ],
      { method: 'FIFO' },
    );
    expect(trades.map((x) => [x.symbol, x.side, x.netPnl.toString()])).toEqual([
      ['A', 'LONG', '100'],
      ['B', 'SHORT', '25'],
    ]);
  });

  it('sorts by time and keeps input order for identical timestamps', () => {
    const late = ex('SELL', '1', '12', 5);
    const early = ex('BUY', '1', '10', 0);
    const [trade] = buildTrades([late, early], { method: 'FIFO' });
    expect(trade!.grossPnl.toString()).toBe('2');

    const a = ex('BUY', '1', '10', 7);
    const b = ex('SELL', '1', '11', 7);
    expect(buildTrades([a, b], { method: 'FIFO' })[0]!.isOpen).toBe(false);
  });

  it('merges many partial fills into one trade', () => {
    const fills = [
      ex('BUY', '3', '10.00', 0),
      ex('BUY', '2', '10.05', 0),
      ex('BUY', '5', '10.10', 1),
      ex('SELL', '4', '10.30', 2),
      ex('SELL', '6', '10.20', 3),
    ];
    const [trade] = buildTrades(fills, { method: 'FIFO' });
    expect(trade!.quantity.toString()).toBe('10');
    expect(trade!.avgEntry.toString()).toBe('10.06');
    expect(trade!.avgExit!.toString()).toBe('10.24');
    expect(trade!.grossPnl.toString()).toBe('1.8');
  });

  it('carries the leg group of the opening execution', () => {
    const [trade] = buildTrades([ex('BUY', '1', '5', 0, { legGroup: 'g1' })], { method: 'FIFO' });
    expect(trade!.legGroup).toBe('g1');
    expect(trade!.avgExit).toBeNull();
  });
});

describe('buildTrades › validation', () => {
  it.each([
    [{ quantity: '0' }, /quantity/],
    [{ price: '-1' }, /price/],
    [{ fees: '-1' }, /fees/],
    [{ multiplier: '0' }, /multiplier/],
    [{ executedAt: new Date('nope') }, /date/],
  ])('rejects %j', (override, message) => {
    expect(() =>
      buildTrades([{ ...ex('BUY', '1', '1', 0), ...override }], { method: 'FIFO' }),
    ).toThrow(message);
  });

  it('rejects a multiplier change inside one position', () => {
    expect(() =>
      buildTrades(
        [
          ex('BUY', '1', '1', 0, { multiplier: '50' }),
          ex('BUY', '1', '1', 1, { multiplier: '75' }),
        ],
        { method: 'FIFO' },
      ),
    ).toThrow(/multiplier 75 differs/);
  });
});

describe('cashFlowPnl and netPositions', () => {
  it('agree with the trades for a flat book', () => {
    const fills = scaleInOut();
    expect(cashFlowPnl(fills).toString()).toBe('296');
    expect(netPositions(fills).get('INFY')!.toString()).toBe('0');
  });

  it('report the open quantity for an open book', () => {
    expect(netPositions(scaleInOut().slice(0, 3)).get('INFY')!.toString()).toBe('50');
  });
});
