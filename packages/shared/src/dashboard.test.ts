import { describe, expect, it } from 'vitest';
import {
  DEFAULT_LAYOUT,
  dashboardQuerySchema,
  dashboardSearchParams,
  layoutSchema,
  templateUpdateSchema,
} from './dashboard.js';

describe('dashboardQuerySchema', () => {
  it('splits comma lists and defaults the unit', () => {
    const q = dashboardQuerySchema.parse({
      accountIds: 'a, b,,c',
      results: 'win,breakeven',
      from: '2026-11-01',
      currency: 'inr',
    });
    expect(q).toMatchObject({
      accountIds: ['a', 'b', 'c'],
      results: ['win', 'breakeven'],
      unit: 'currency',
      currency: 'INR',
    });
    expect(q.tagIds).toBeUndefined();
  });

  it('rejects bad dates, reversed ranges and unknown results', () => {
    expect(dashboardQuerySchema.safeParse({ from: '01-11-2026' }).success).toBe(false);
    expect(dashboardQuerySchema.safeParse({ from: '2026-11-05', to: '2026-11-01' }).success).toBe(
      false,
    );
    expect(dashboardQuerySchema.safeParse({ results: 'win,maybe' }).success).toBe(false);
    expect(dashboardQuerySchema.safeParse({ unit: 'bananas' }).success).toBe(false);
  });

  it('round-trips through dashboardSearchParams', () => {
    const params = dashboardSearchParams(
      { accountIds: ['a', 'b'], side: 'LONG', tagIds: [], from: '' },
      { unit: 'r', currency: undefined },
    );
    expect(params.toString()).toBe('accountIds=a%2Cb&side=LONG&unit=r');
    const q = dashboardQuerySchema.parse(Object.fromEntries(params));
    expect(q).toMatchObject({ accountIds: ['a', 'b'], side: 'LONG', unit: 'r' });
  });
});

describe('layoutSchema', () => {
  it('accepts the default layout', () => {
    expect(layoutSchema.parse(DEFAULT_LAYOUT)).toEqual(DEFAULT_LAYOUT);
  });

  it('caps KPIs at five, unique, and widget ids unique', () => {
    const six = { ...DEFAULT_LAYOUT, kpis: [...DEFAULT_LAYOUT.kpis, 'fees'] };
    expect(layoutSchema.safeParse(six).success).toBe(false);
    const dup = { ...DEFAULT_LAYOUT, kpis: ['netPnl', 'netPnl'] };
    expect(layoutSchema.safeParse(dup).success).toBe(false);
    const ids = {
      ...DEFAULT_LAYOUT,
      widgets: [DEFAULT_LAYOUT.widgets[0], DEFAULT_LAYOUT.widgets[0]],
    };
    expect(layoutSchema.safeParse(ids).success).toBe(false);
  });

  it('rejects unknown widgets and sizes', () => {
    const w = (x: object) => ({
      ...DEFAULT_LAYOUT,
      widgets: [{ id: 'x', type: 'trades', w: 6, h: 1, ...x }],
    });
    expect(layoutSchema.safeParse(w({ type: 'pie' })).success).toBe(false);
    expect(layoutSchema.safeParse(w({ w: 5 })).success).toBe(false);
    expect(layoutSchema.safeParse(w({ h: 3 })).success).toBe(false);
  });

  it('template updates cannot unset the default', () => {
    expect(templateUpdateSchema.safeParse({ isDefault: false }).success).toBe(false);
    expect(templateUpdateSchema.safeParse({}).success).toBe(false);
    expect(templateUpdateSchema.safeParse({ name: 'Swing' }).success).toBe(true);
  });
});
