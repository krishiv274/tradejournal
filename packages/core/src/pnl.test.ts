import { describe, expect, it } from 'vitest';
import { money } from './money.js';
import { rMultiple, roundTripPnl } from './pnl.js';

describe('roundTripPnl', () => {
  it('long equity in INR (METRICS worked example)', () => {
    // 10 RELIANCE @ 2450.50 → 2475.25, ₹23.60 charges
    const r = roundTripPnl({
      side: 'LONG',
      quantity: '10',
      entryPrice: '2450.50',
      exitPrice: '2475.25',
      fees: '23.60',
    });
    expect(r.gross.toFixed(2)).toBe('247.50');
    expect(r.net.toFixed(2)).toBe('223.90');
  });

  it('short index future with a lot multiplier (METRICS worked example)', () => {
    // 1 NIFTY lot (75) short 24510.00 → 24480.50, ₹120.35 charges
    const r = roundTripPnl({
      side: 'SHORT',
      quantity: '1',
      entryPrice: '24510.00',
      exitPrice: '24480.50',
      multiplier: '75',
      fees: '120.35',
    });
    expect(r.gross.toFixed(2)).toBe('2212.50');
    expect(r.net.toFixed(2)).toBe('2092.15');
  });

  it('losing long trade is negative and fees deepen the loss', () => {
    const r = roundTripPnl({
      side: 'LONG',
      quantity: '100',
      entryPrice: '187.40',
      exitPrice: '186.95',
      fees: '1.00',
    });
    expect(r.gross.toFixed(2)).toBe('-45.00');
    expect(r.net.toFixed(2)).toBe('-46.00');
  });

  it('defaults multiplier to 1 and fees to 0', () => {
    const r = roundTripPnl({ side: 'SHORT', quantity: '2', entryPrice: '10', exitPrice: '12' });
    expect(r.gross.toString()).toBe('-4');
    expect(r.net.toString()).toBe('-4');
  });

  it('keeps exact decimal precision for fractional forex lots', () => {
    // 0.1 + 0.2 style traps: 0.3 lots × 100000 × 0.00015
    const r = roundTripPnl({
      side: 'LONG',
      quantity: '0.3',
      entryPrice: '1.08420',
      exitPrice: '1.08435',
      multiplier: '100000',
    });
    expect(r.gross.toString()).toBe('4.5');
  });

  it.each([
    [{ quantity: '0' }, /quantity/],
    [{ multiplier: '0' }, /multiplier/],
    [{ entryPrice: '-1' }, /prices/],
    [{ fees: '-0.01' }, /fees/],
  ])('rejects invalid input %j', (override, message) => {
    expect(() =>
      roundTripPnl({ side: 'LONG', quantity: '1', entryPrice: '1', exitPrice: '2', ...override }),
    ).toThrow(message);
  });
});

describe('rMultiple', () => {
  it('divides net P&L by planned risk (METRICS worked example)', () => {
    expect(rMultiple(money('223.90'), '100')?.toString()).toBe('2.239');
    expect(rMultiple(money('-50'), '100')?.toString()).toBe('-0.5');
  });

  it('is null without a positive risk', () => {
    expect(rMultiple(money('10'), null)).toBeNull();
    expect(rMultiple(money('10'), undefined)).toBeNull();
    expect(rMultiple(money('10'), '0')).toBeNull();
  });
});
