import { describe, expect, it } from 'vitest';
import { CORE_VERSION, money, sumMoney } from './index.js';

describe('money', () => {
  it('avoids binary float error (0.1 + 0.2 === 0.3)', () => {
    expect(sumMoney([money('0.1'), money('0.2')]).equals(money('0.3'))).toBe(true);
  });

  it('sums INR amounts with paise precision', () => {
    const fills = ['1234.55', '-200.05', '0.50'].map(money);
    expect(sumMoney(fills).toFixed(2)).toBe('1035.00');
  });

  it('returns zero for an empty set', () => {
    expect(sumMoney([]).isZero()).toBe(true);
  });

  it('accepts Decimal input', () => {
    expect(money(money('5')).toString()).toBe('5');
  });

  it('rejects non-finite values', () => {
    expect(() => money('Infinity')).toThrow(RangeError);
    expect(() => money('NaN')).toThrow(RangeError);
  });

  it('exposes a version', () => {
    expect(CORE_VERSION).toMatch(/^\d+\.\d+\.\d+$/);
  });
});
