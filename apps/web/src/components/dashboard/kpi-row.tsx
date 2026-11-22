'use client';

import { KPI_CATALOG } from '@tradejournal/core/dashboard';
import { KPI_KEYS, MAX_KPIS, type DashboardDto, type KpiKey } from '@tradejournal/shared';
import { Check, SlidersHorizontal } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Card, Skeleton } from '@/components/ui/surface';
import { formatKpi, kpiTone, type FormatContext } from '@/lib/dashboard-format';
import { cn } from '@/lib/utils';

const GRID: Record<number, string> = {
  0: '',
  1: 'lg:grid-cols-1',
  2: 'lg:grid-cols-2',
  3: 'lg:grid-cols-3',
  4: 'lg:grid-cols-4',
  5: 'lg:grid-cols-5',
};

export function KpiRow({
  kpis,
  d,
  ctx,
  editing,
  onChange,
}: {
  kpis: KpiKey[];
  d: DashboardDto | undefined;
  ctx: FormatContext;
  editing: boolean;
  onChange: (next: KpiKey[]) => void;
}) {
  const [picking, setPicking] = useState(false);
  return (
    <>
      {editing && (
        <Button
          variant="outline"
          size="sm"
          onClick={() => setPicking(true)}
          data-testid="pick-kpis"
          className="border-dashed border-accent/50 text-accent"
        >
          <SlidersHorizontal className="h-4 w-4" aria-hidden="true" /> Choose KPIs ({kpis.length}/
          {MAX_KPIS})
        </Button>
      )}
      <div
        className={cn('stagger grid grid-cols-2 gap-3 sm:grid-cols-3', GRID[kpis.length])}
        data-testid="kpi-row"
      >
        {kpis.map((key) => {
          const value = d ? (d.kpis[key] ?? null) : null;
          const tone = kpiTone(key, value);
          return (
            <Card
              key={key}
              className="relative overflow-hidden p-4 hover:border-accent/40 hover:shadow-[0_0_40px_-12px_var(--glow)]"
            >
              <p className="truncate text-[11px] font-medium tracking-wide text-muted uppercase">
                {KPI_CATALOG[key].label}
              </p>
              {d ? (
                <p
                  data-testid={`kpi-${key}`}
                  className={cn(
                    'tabular animate-fade mt-1.5 truncate font-mono text-xl font-semibold',
                    tone === 'profit' && 'text-profit',
                    tone === 'loss' && 'text-loss',
                  )}
                >
                  {formatKpi(key, value, ctx)}
                </p>
              ) : (
                <Skeleton className="mt-2 h-7 w-20" />
              )}
              {key === 'netPnl' && d && ctx.unit === 'currency' && (
                <p
                  className="tabular mt-0.5 text-[11px] leading-snug text-muted"
                  data-testid="kpi-netPnl-detail"
                >
                  Gross {formatKpi('grossPnl', d.kpis.grossPnl, ctx)} · charges{' '}
                  {formatKpi('fees', d.kpis.fees, ctx)}
                </p>
              )}
            </Card>
          );
        })}
      </div>
      <KpiPicker
        open={picking}
        onClose={() => setPicking(false)}
        value={kpis}
        onChange={onChange}
      />
    </>
  );
}

function KpiPicker({
  open,
  onClose,
  value,
  onChange,
}: {
  open: boolean;
  onClose: () => void;
  value: KpiKey[];
  onChange: (next: KpiKey[]) => void;
}) {
  const full = value.length >= MAX_KPIS;
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="KPI widgets"
      description={`Pick up to ${MAX_KPIS}. They show in the order you pick them.`}
    >
      <div className="grid max-h-[55dvh] grid-cols-1 gap-1 overflow-auto sm:grid-cols-2">
        {KPI_KEYS.map((key) => {
          const on = value.includes(key);
          const disabled = !on && full;
          return (
            <button
              key={key}
              type="button"
              role="checkbox"
              aria-checked={on}
              disabled={disabled}
              onClick={() => onChange(on ? value.filter((k) => k !== key) : [...value, key])}
              className={cn(
                'flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm outline-none hover:bg-surface-raised focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-40',
                on && 'bg-accent-soft',
              )}
            >
              <span
                className={cn(
                  'flex h-4 w-4 shrink-0 items-center justify-center rounded border border-border',
                  on && 'border-accent bg-accent text-accent-foreground',
                )}
              >
                {on && <Check className="h-3 w-3" aria-hidden="true" />}
              </span>
              {KPI_CATALOG[key].label}
            </button>
          );
        })}
      </div>
      <div className="mt-5 flex justify-end">
        <Button onClick={onClose}>Done</Button>
      </div>
    </Dialog>
  );
}
