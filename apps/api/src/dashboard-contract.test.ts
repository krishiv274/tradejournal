import { DEFAULT_KPIS, KPI_KEYS as CORE_KPIS, MAX_KPIS as CORE_MAX } from '@tradejournal/core';
import { DEFAULT_LAYOUT, KPI_KEYS, MAX_KPIS } from '@tradejournal/shared';
import { describe, expect, it } from 'vitest';

describe('dashboard contract', () => {
  it('shared KPI keys mirror the core catalog', () => {
    expect([...KPI_KEYS]).toEqual([...CORE_KPIS]);
    expect(MAX_KPIS).toBe(CORE_MAX);
    expect(DEFAULT_LAYOUT.kpis).toEqual([...DEFAULT_KPIS]);
  });
});
