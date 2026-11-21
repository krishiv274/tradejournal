import { describe, expect, it } from 'vitest';
import { buildTrades } from './aggregate.js';
import {
  INDIAN_RATES,
  indianCharges,
  percentCommission,
  perUnitCommission,
  type ChargeBreakdown,
} from './charges.js';
import { excursions, exitEfficiency } from './excursion.js';
import { money, roundTo } from './money.js';
import { groupLegs } from './multileg.js';
import { pipSize, toUnits } from './units.js';

const fmt = (c: ChargeBreakdown) =>
  Object.fromEntries(Object.entries(c).map(([k, v]) => [k, v.toFixed(2)]));

describe('indianCharges (METRICS worked examples)', () => {
  it('equity intraday: 10 RELIANCE 2450.50 → 2475.25', () => {
    expect(
      fmt(indianCharges({ segment: 'EQUITY_INTRADAY', buyValue: '24505', sellValue: '24752.50' })),
    ).toEqual({
      brokerage: '14.78',
      stt: '6.19',
      exchange: '1.46',
      sebi: '0.05',
      stamp: '0.74',
      gst: '2.93',
      total: '26.15',
    });
  });

  it('equity delivery: ₹1,00,000 buy, ₹1,01,000 sell', () => {
    expect(
      fmt(indianCharges({ segment: 'EQUITY_DELIVERY', buyValue: '100000', sellValue: '101000' })),
    ).toEqual({
      brokerage: '0.00',
      stt: '201.00',
      exchange: '5.97',
      sebi: '0.20',
      stamp: '15.00',
      gst: '1.11',
      total: '223.28',
    });
  });

  it('index futures: 1 NIFTY lot (75) 24510 → 24480.50', () => {
    expect(
      fmt(indianCharges({ segment: 'FUTURES', buyValue: '1838250', sellValue: '1836037.5' })),
    ).toEqual({
      brokerage: '40.00',
      stt: '367.21',
      exchange: '63.57',
      sebi: '3.67',
      stamp: '36.77',
      gst: '19.30',
      total: '530.52',
    });
  });

  it('options: 75 qty premium 120 → 150', () => {
    expect(
      fmt(indianCharges({ segment: 'OPTIONS', buyValue: '9000', sellValue: '11250' })),
    ).toEqual({
      brokerage: '40.00',
      stt: '11.25',
      exchange: '7.09',
      sebi: '0.02',
      stamp: '0.27',
      gst: '8.48',
      total: '67.11',
    });
  });

  it('charges nothing for a leg that did not happen and supports BSE', () => {
    const c = indianCharges({
      segment: 'EQUITY_INTRADAY',
      exchange: 'BSE',
      buyValue: '10000',
      sellValue: '0',
    });
    expect(c.brokerage.toFixed(2)).toBe('3.00');
    expect(c.exchange.toFixed(2)).toBe('0.38');
  });

  it('accepts custom rates and brokerage plans', () => {
    const c = indianCharges({
      segment: 'EQUITY_INTRADAY',
      buyValue: '1000',
      sellValue: '1000',
      brokerage: { percent: '0', cap: '0', flat: '0' },
      rates: { ...INDIAN_RATES, gst: '0' },
    });
    expect(c.brokerage.toString()).toBe('0');
    expect(c.gst.toString()).toBe('0');
  });

  it('rejects negative values', () => {
    expect(() => indianCharges({ segment: 'OPTIONS', buyValue: '-1', sellValue: '0' })).toThrow(
      RangeError,
    );
  });
});

describe('generic commissions', () => {
  it('per unit with minimum and maximum (METRICS worked example)', () => {
    expect(perUnitCommission({ quantity: '100', rate: '0.005', min: '1' }).toString()).toBe('1');
    expect(perUnitCommission({ quantity: '1000', rate: '0.005', min: '1' }).toString()).toBe('5');
    expect(perUnitCommission({ quantity: '1000000', rate: '0.005', max: '100' }).toString()).toBe(
      '100',
    );
  });

  it('percent of notional', () => {
    expect(percentCommission({ notional: '50000', rate: '0.001' }).toString()).toBe('50');
  });
});

describe('excursions and exit efficiency (METRICS worked example)', () => {
  const bars = [
    { high: '102', low: '99' },
    { high: '106', low: '98.5' },
    { high: '104', low: '101' },
  ];

  it('long: MFE from highest high, MAE from lowest low', () => {
    const e = excursions({ side: 'LONG', entryPrice: '100', quantity: '10' }, bars);
    expect([e.mfe.toString(), e.mae.toString()]).toEqual(['60', '-15']);
  });

  it('short mirrors the long case and applies the multiplier', () => {
    const e = excursions(
      { side: 'SHORT', entryPrice: '100', quantity: '1', multiplier: '2' },
      bars,
    );
    expect([e.mfe.toString(), e.mae.toString()]).toEqual(['3', '-12']);
  });

  it('never-favourable / never-adverse sides are zero; no bars → zeros', () => {
    const up = excursions({ side: 'LONG', entryPrice: '90', quantity: '1' }, bars);
    expect(up.mae.toString()).toBe('0');
    const down = excursions({ side: 'LONG', entryPrice: '110', quantity: '1' }, bars);
    expect(down.mfe.toString()).toBe('0');
    const none = excursions({ side: 'LONG', entryPrice: '1', quantity: '1' }, []);
    expect([none.mae.toString(), none.mfe.toString()]).toEqual(['0', '0']);
  });

  it('exit efficiency = gross ÷ MFE', () => {
    const e = exitEfficiency(money('40'), money('60'))!;
    expect(roundTo(e.efficiency, 4).toString()).toBe('0.6667');
    expect(e.leftOnTable.toString()).toBe('20');
    expect(exitEfficiency(money('-5'), money('20'))!.efficiency.toString()).toBe('-0.25');
    expect(exitEfficiency(money('5'), money('0'))).toBeNull();
    expect(exitEfficiency(money('5'), null)).toBeNull();
  });
});

describe('display units (METRICS worked example)', () => {
  it('converts a futures trade into every unit', () => {
    const u = toUnits({
      side: 'SHORT',
      entryPrice: '24510',
      exitPrice: '24480.50',
      netPnl: money('2092.15'),
      initialRisk: '1500',
      balance: '500000',
      tickSize: '0.05',
    });
    expect(u.currency!.toString()).toBe('2092.15');
    expect(u.points!.toString()).toBe('29.5');
    expect(u.ticks!.toString()).toBe('590');
    expect(roundTo(u.r!, 4).toString()).toBe('1.3948');
    expect(roundTo(u.percent!, 4).toString()).toBe('0.4184');
    expect(u.pips).toBeNull();
  });

  it('pips for FX, JPY quote uses 0.01', () => {
    expect(pipSize('EURUSD').toString()).toBe('0.0001');
    expect(pipSize('usd/jpy').toString()).toBe('0.01');
    const u = toUnits({
      side: 'LONG',
      entryPrice: '1.08420',
      exitPrice: '1.08435',
      netPnl: money('15'),
      pipSize: pipSize('EURUSD'),
      initialRisk: '0',
      balance: null,
    });
    expect(u.pips!.toString()).toBe('1.5');
    expect(u.r).toBeNull();
    expect(u.percent).toBeNull();
  });
});

describe('groupLegs (METRICS worked example)', () => {
  it('sums a bull call spread into one position', () => {
    const t0 = Date.UTC(2026, 10, 16, 4);
    const leg = (id: string, symbol: string, side: 'BUY' | 'SELL', price: string, min: number) => ({
      id,
      symbol,
      side,
      quantity: '1',
      price,
      fees: '20',
      multiplier: '75',
      executedAt: new Date(t0 + min * 60_000),
      legGroup: 'spread-1',
    });
    const trades = buildTrades(
      [
        leg('a', 'NIFTY24500CE', 'BUY', '180', 0),
        leg('b', 'NIFTY24600CE', 'SELL', '130', 0),
        leg('c', 'NIFTY24500CE', 'SELL', '230', 30),
        leg('d', 'NIFTY24600CE', 'BUY', '160', 45),
        { ...leg('e', 'BANKNIFTY', 'BUY', '1', 1), legGroup: null },
      ],
      { method: 'FIFO' },
    );
    const { singles, groups } = groupLegs(trades);
    expect(singles.map((s) => s.symbol)).toEqual(['BANKNIFTY']);
    const g = groups[0]!;
    expect(g.symbols).toEqual(['NIFTY24500CE', 'NIFTY24600CE']);
    expect(g.isOpen).toBe(false);
    expect(g.closedAt).toEqual(new Date(t0 + 45 * 60_000));
    // (230 − 180) × 75 + (130 − 160) × 75 = 3750 − 2250
    expect(g.grossPnl.toString()).toBe('1500');
    expect(g.fees.toString()).toBe('80');
    expect(g.netPnl.toString()).toBe('1420');
  });

  it('orders several groups by their opening time', () => {
    const fill = (id: string, group: string, ms: number) => ({
      id,
      symbol: id,
      side: 'BUY' as const,
      quantity: '1',
      price: '1',
      executedAt: new Date(ms),
      legGroup: group,
    });
    const trades = buildTrades([fill('late', 'g2', 5000), fill('early', 'g1', 1000)], {
      method: 'FIFO',
    });
    expect(groupLegs(trades).groups.map((g) => g.legGroup)).toEqual(['g1', 'g2']);
  });

  it('is open while any leg is open', () => {
    const trades = buildTrades(
      [
        {
          id: 'x',
          symbol: 'A',
          side: 'BUY',
          quantity: '1',
          price: '1',
          executedAt: new Date(0),
          legGroup: 'g',
        },
      ],
      { method: 'FIFO' },
    );
    const g = groupLegs(trades).groups[0]!;
    expect(g.isOpen).toBe(true);
    expect(g.closedAt).toBeNull();
  });
});
