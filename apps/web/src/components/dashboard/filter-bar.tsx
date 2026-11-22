'use client';

import type { DashboardFilterState, DashboardOptions, TradeResult } from '@tradejournal/shared';
import { Check, ChevronDown, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input, Select } from '@/components/ui/field';
import { Menu } from '@/components/ui/menu';
import { DATE_PRESETS, presetRange, type DatePreset } from '@/lib/dashboard-format';
import { cn } from '@/lib/utils';

interface Choice {
  value: string;
  label: string;
  hint?: string | undefined;
}

/** Popover with a checkbox list; "any of" semantics, empty = all. */
function MultiSelect({
  label,
  choices,
  value,
  onChange,
  testId,
}: {
  label: string;
  choices: Choice[];
  value: string[] | undefined;
  onChange: (next: string[] | undefined) => void;
  testId: string;
}) {
  const selected = new Set(value ?? []);
  const summary =
    selected.size === 0
      ? label
      : selected.size === 1
        ? (choices.find((c) => selected.has(c.value))?.label ?? label)
        : `${label} · ${selected.size}`;
  return (
    <Menu
      align="start"
      className="max-h-80 w-64 overflow-auto"
      trigger={(props) => (
        <button
          type="button"
          {...props}
          data-testid={testId}
          className={cn(
            'inline-flex h-9 items-center gap-1.5 rounded-lg border border-border bg-surface px-3 text-sm outline-none hover:border-accent/50 focus-visible:ring-2 focus-visible:ring-ring',
            selected.size > 0 && 'border-accent/60 bg-accent-soft text-accent-strong',
          )}
        >
          <span className="max-w-36 truncate">{summary}</span>
          <ChevronDown className="h-3.5 w-3.5 opacity-60" aria-hidden="true" />
        </button>
      )}
    >
      {() => (
        <div role="group" aria-label={label}>
          {choices.length === 0 && <p className="px-2.5 py-2 text-sm text-muted">Nothing yet</p>}
          {choices.map((c) => {
            const on = selected.has(c.value);
            return (
              <button
                key={c.value}
                type="button"
                role="menuitemcheckbox"
                aria-checked={on}
                onClick={() => {
                  const next = new Set(selected);
                  if (on) next.delete(c.value);
                  else next.add(c.value);
                  onChange(next.size ? [...next] : undefined);
                }}
                className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm outline-none hover:bg-surface-raised focus-visible:bg-surface-raised"
              >
                <span
                  className={cn(
                    'flex h-4 w-4 shrink-0 items-center justify-center rounded border border-border',
                    on && 'border-accent bg-accent text-accent-foreground',
                  )}
                >
                  {on && <Check className="h-3 w-3" aria-hidden="true" />}
                </span>
                <span className="min-w-0 flex-1 truncate">{c.label}</span>
                {c.hint && <span className="text-[11px] text-muted">{c.hint}</span>}
              </button>
            );
          })}
        </div>
      )}
    </Menu>
  );
}

const RESULT_CHOICES: { value: TradeResult; label: string }[] = [
  { value: 'win', label: 'Winners' },
  { value: 'loss', label: 'Losers' },
  { value: 'breakeven', label: 'Break-even' },
];

/** Which preset (if any) the current range equals. */
function currentPreset(filters: DashboardFilterState, today: string): DatePreset | 'custom' {
  for (const p of DATE_PRESETS) {
    const r = presetRange(p.key, today);
    if (r.from === filters.from && r.to === filters.to) return p.key;
  }
  return 'custom';
}

export function FilterBar({
  filters,
  onChange,
  options,
  today,
}: {
  filters: DashboardFilterState;
  onChange: (next: DashboardFilterState) => void;
  options: DashboardOptions | undefined;
  today: string;
}) {
  const set = (patch: Partial<DashboardFilterState>) => onChange({ ...filters, ...patch });
  const preset = currentPreset(filters, today);
  const active = Object.values(filters).filter((v) =>
    Array.isArray(v) ? v.length > 0 : v !== undefined && v !== '',
  ).length;

  return (
    <div className="flex flex-wrap items-center gap-2" data-testid="filter-bar">
      <Select
        aria-label="Date range"
        data-testid="filter-date"
        value={preset}
        onChange={(e) => {
          const v = e.target.value as DatePreset | 'custom';
          if (v === 'custom') set({ from: filters.from ?? today, to: filters.to ?? today });
          else set({ from: undefined, to: undefined, ...presetRange(v, today) });
        }}
        className="h-9 w-auto"
      >
        {DATE_PRESETS.map((p) => (
          <option key={p.key} value={p.key}>
            {p.label}
          </option>
        ))}
        <option value="custom">Custom range</option>
      </Select>
      {preset === 'custom' && (
        <div className="flex items-center gap-1.5">
          <Input
            type="date"
            aria-label="From"
            value={filters.from ?? ''}
            max={filters.to}
            onChange={(e) => set({ from: e.target.value || undefined })}
            className="h-9 w-auto"
          />
          <span className="text-muted">–</span>
          <Input
            type="date"
            aria-label="To"
            value={filters.to ?? ''}
            min={filters.from}
            onChange={(e) => set({ to: e.target.value || undefined })}
            className="h-9 w-auto"
          />
        </div>
      )}
      <MultiSelect
        label="Accounts"
        testId="filter-accounts"
        value={filters.accountIds}
        onChange={(accountIds) => set({ accountIds })}
        choices={(options?.accounts ?? []).map((a) => ({
          value: a.id,
          label: a.name,
          hint: a.currency,
        }))}
      />
      <MultiSelect
        label="Symbols"
        testId="filter-symbols"
        value={filters.symbols}
        onChange={(symbols) => set({ symbols })}
        choices={(options?.symbols ?? []).map((s) => ({ value: s, label: s }))}
      />
      <Select
        aria-label="Side"
        data-testid="filter-side"
        value={filters.side ?? ''}
        onChange={(e) =>
          set({ side: (e.target.value || undefined) as 'LONG' | 'SHORT' | undefined })
        }
        className="h-9 w-auto"
      >
        <option value="">Long & short</option>
        <option value="LONG">Long</option>
        <option value="SHORT">Short</option>
      </Select>
      <MultiSelect
        label="Strategies"
        testId="filter-strategies"
        value={filters.strategyIds}
        onChange={(strategyIds) => set({ strategyIds })}
        choices={[
          ...(options?.strategies ?? []).map((s) => ({ value: s.id, label: s.name })),
          { value: 'none', label: 'No strategy' },
        ]}
      />
      <MultiSelect
        label="Tags"
        testId="filter-tags"
        value={filters.tagIds}
        onChange={(tagIds) => set({ tagIds })}
        choices={(options?.tags ?? []).map((t) => ({
          value: t.id,
          label: t.name,
          hint: t.category ?? undefined,
        }))}
      />
      <MultiSelect
        label="Result"
        testId="filter-results"
        value={filters.results}
        onChange={(results) => set({ results: results as TradeResult[] | undefined })}
        choices={RESULT_CHOICES}
      />
      {active > 0 && (
        <Button variant="ghost" size="sm" onClick={() => onChange({})} data-testid="filter-clear">
          <X className="h-3.5 w-3.5" aria-hidden="true" /> Clear ({active})
        </Button>
      )}
    </div>
  );
}
