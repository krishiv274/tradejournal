import { describe, expect, it } from 'vitest';
import {
  formatAmount,
  formatAxis,
  formatCompactAmount,
  formatDuration,
  formatFraction,
  formatKpi,
  kpiTone,
  MASK,
  presetRange,
  type FormatContext,
} from './dashboard-format';

const inr: FormatContext = { unit: 'currency', currency: 'INR', privacy: false };
const hidden: FormatContext = { ...inr, privacy: true };

describe('formatAmount', () => {
  it('formats money exactly from decimal strings', () => {
    expect(formatAmount('123456.785', inr, { signed: true })).toBe('+₹1,23,456.79');
    expect(formatAmount('-50', { ...inr, currency: 'USD' })).toBe('-$50.00');
    expect(formatAmount(null, inr)).toBe('—');
  });

  it('privacy mode masks money but not other units', () => {
    expect(formatAmount('280', hidden)).toBe(MASK);
    expect(formatAmount('1.5', { ...hidden, unit: 'r' }, { signed: true })).toBe('+1.50R');
    expect(formatAmount('40', { ...hidden, unit: 'ticks' })).toBe('40.00 ticks');
    expect(formatAmount('0.42', { ...hidden, unit: 'percent' })).toBe('0.42%');
  });
});

describe('formatKpi', () => {
  it('formats by kind', () => {
    expect(formatKpi('netPnl', '280', inr)).toBe('+₹280.00');
    expect(formatKpi('winRate', '0.5714285714', inr)).toBe('57.1%');
    expect(formatKpi('profitFactor', '2.2173913043', inr)).toBe('2.22');
    expect(formatKpi('edgeScore', '70.4', inr)).toBe('70.4');
    expect(formatKpi('totalTrades', '8', inr)).toBe('8');
    expect(formatKpi('avgHold', '1800000', inr)).toBe('30m 0s');
    expect(formatKpi('grossPnl', '296', inr)).toBe('+₹296.00');
    expect(formatKpi('fees', '16', inr)).toBe('₹16.00');
    expect(formatKpi('profitFactor', null, inr)).toBe('—');
  });

  it('privacy hides every money KPI and keeps ratios', () => {
    expect(formatKpi('netPnl', '280', hidden)).toBe(MASK);
    expect(formatKpi('fees', '16', hidden)).toBe(MASK);
    expect(formatKpi('winRate', '0.5', hidden)).toBe('50.0%');
    expect(formatKpi('profitFactor', '2', hidden)).toBe('2.00');
  });

  it('colours results and ratios', () => {
    expect(kpiTone('netPnl', '-1')).toBe('loss');
    expect(kpiTone('netPnl', '0')).toBeUndefined();
    expect(kpiTone('largestWin', '5')).toBe('profit');
    expect(kpiTone('fees', '5')).toBeUndefined();
    expect(kpiTone('profitFactor', '0.8')).toBe('loss');
    expect(kpiTone('winRate', '0.8')).toBeUndefined();
    expect(kpiTone('netPnl', null)).toBeUndefined();
  });
});

describe('small formatters', () => {
  it('durations, fractions and axes', () => {
    expect(formatDuration('45000')).toBe('45s');
    expect(formatDuration(String(2 * 3_600_000 + 5 * 60_000))).toBe('2h 5m');
    expect(formatDuration(String(26 * 3_600_000))).toBe('1d 2h');
    expect(formatDuration(null)).toBe('—');
    expect(formatFraction('0.75')).toBe('75.0%');
    expect(formatAxis(12500, inr)).toBe('₹12.5K');
    expect(formatAxis(-12500, inr)).toBe('-₹12.5K');
    expect(formatAxis(12500, hidden)).toBe('');
    expect(formatAxis(1.5, { ...inr, unit: 'r' })).toBe('1.5R');
    expect(formatAxis(30, { ...inr, unit: 'ticks' })).toBe('30');
  });
});

describe('presetRange', () => {
  it('ranges are inclusive and month-aware', () => {
    expect(presetRange('all', '2026-11-22')).toEqual({});
    expect(presetRange('7d', '2026-11-22')).toEqual({ from: '2026-11-16', to: '2026-11-22' });
    expect(presetRange('30d', '2026-03-01')).toEqual({ from: '2026-01-31', to: '2026-03-01' });
    expect(presetRange('90d', '2026-11-22').from).toBe('2026-08-25');
    expect(presetRange('mtd', '2026-11-22')).toEqual({ from: '2026-11-01', to: '2026-11-22' });
    expect(presetRange('lastMonth', '2026-01-15')).toEqual({
      from: '2025-12-01',
      to: '2025-12-31',
    });
    expect(presetRange('ytd', '2026-11-22')).toEqual({ from: '2026-01-01', to: '2026-11-22' });
  });
});

describe('formatCompactAmount', () => {
  it('shortens money for calendar cells and respects privacy', () => {
    expect(formatCompactAmount('12186.4', inr)).toBe('+₹12.2K');
    expect(formatCompactAmount('-9817.16', inr)).toBe('-₹9.8K');
    expect(formatCompactAmount('0', inr)).toBe('₹0');
    expect(formatCompactAmount('12186.4', hidden)).toBe(MASK);
    expect(formatCompactAmount('1.5', { ...inr, unit: 'r' })).toBe('+1.50R');
  });
});
