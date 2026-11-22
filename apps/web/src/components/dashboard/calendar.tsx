'use client';

import { monthGrid, type CalendarDay } from '@tradejournal/core/dashboard';
import { money } from '@tradejournal/core/money';
import type { DashboardDto } from '@tradejournal/shared';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import {
  formatAmount,
  formatCompactAmount,
  formatFraction,
  toChartNumber,
  type FormatContext,
} from '@/lib/dashboard-format';
import { cn } from '@/lib/utils';
import { WidgetFrame } from './widget-frame';

const WEEK_LABELS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

function toCoreDays(list: DashboardDto['calendar']): CalendarDay[] {
  return list.map((x) => ({
    date: x.date,
    pnl: money(x.pnl),
    trades: x.trades,
    wins: x.wins,
    losses: x.losses,
    winRate: x.winRate === null ? null : money(x.winRate),
    r: x.r === null ? null : money(x.r),
  }));
}

/** Starts on the month of the latest trade in view (or the current month). */
function initialMonth(list: DashboardDto['calendar']): { year: number; month: number } {
  const last = list.at(-1)?.date ?? new Date().toISOString().slice(0, 10);
  return { year: Number(last.slice(0, 4)), month: Number(last.slice(5, 7)) };
}

/**
 * Standard and advanced P&L calendar. The grid and weekly totals come from core's
 * `monthGrid`; advanced mode adds win %, R and colour intensity scaled to the month's
 * largest day.
 */
export function CalendarWidget({
  d,
  ctx,
  advanced,
}: {
  d: DashboardDto;
  ctx: FormatContext;
  advanced: boolean;
}) {
  const days = useMemo(() => toCoreDays(d.calendar), [d.calendar]);
  const latest = d.calendar.at(-1)?.date;
  const [picked, setPicked] = useState<{ year: number; month: number; for?: string }>();
  // A new data set (filters changed) jumps back to its latest month.
  const at = picked && picked.for === latest ? picked : initialMonth(d.calendar);
  const grid = useMemo(() => monthGrid(days, at.year, at.month), [days, at.year, at.month]);

  const move = (delta: number) => {
    const m = at.month - 1 + delta;
    setPicked({
      year: at.year + Math.floor(m / 12),
      month: (((m % 12) + 12) % 12) + 1,
      for: latest,
    });
  };
  const maxAbs = Math.max(
    1e-9,
    ...grid.weeks.flatMap((w) =>
      w.cells.map((c) => Math.abs(toChartNumber(c.stats?.pnl.toString()))),
    ),
  );
  const monthLabel = new Intl.DateTimeFormat('en-US', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(at.year, at.month - 1, 1)));

  return (
    <WidgetFrame
      title={advanced ? 'P&L calendar · advanced' : 'P&L calendar'}
      subtitle={
        <span data-testid="calendar-month-total">
          {monthLabel}: {formatAmount(grid.pnl.toString(), ctx, { signed: true })} ·{' '}
          {grid.tradingDays} days
        </span>
      }
      actions={
        <>
          <Button variant="ghost" size="icon" aria-label="Previous month" onClick={() => move(-1)}>
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          </Button>
          <Button variant="ghost" size="icon" aria-label="Next month" onClick={() => move(1)}>
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </Button>
        </>
      }
      bodyClassName="overflow-auto"
    >
      <div className="grid min-w-[520px] grid-cols-[repeat(7,minmax(0,1fr))_minmax(0,1.1fr)] gap-1 text-xs">
        {[...WEEK_LABELS, 'Week'].map((l) => (
          <div key={l} className="px-1 pb-1 text-center text-[11px] font-medium text-muted">
            {l}
          </div>
        ))}
        {grid.weeks.map((week, wi) => (
          <div key={wi} className="contents">
            {week.cells.map((c) => {
              const s = c.stats;
              const v = s ? toChartNumber(s.pnl.toString()) : 0;
              const tone = !s ? null : v > 0 ? 'profit' : v < 0 ? 'loss' : 'flat';
              const intensity = advanced && s ? 0.12 + 0.5 * (Math.abs(v) / maxAbs) : 0.16;
              return (
                <div
                  key={c.date}
                  data-testid={s ? `cal-${c.date}` : undefined}
                  title={
                    s
                      ? `${formatAmount(s.pnl.toString(), ctx, { signed: true })} · ${s.trades} trades`
                      : undefined
                  }
                  className={cn(
                    'relative flex min-h-14 flex-col rounded-lg border p-1.5',
                    c.inMonth ? 'border-border' : 'border-transparent opacity-40',
                    tone === 'flat' && 'bg-surface-raised',
                  )}
                  style={
                    tone === 'profit' || tone === 'loss'
                      ? {
                          backgroundColor: `color-mix(in oklch, var(--${tone}) ${Math.round(intensity * 100)}%, transparent)`,
                          borderColor: `color-mix(in oklch, var(--${tone}) 45%, transparent)`,
                        }
                      : undefined
                  }
                >
                  <span className="text-[10px] text-muted">{c.day}</span>
                  {s && (
                    <div className="mt-auto space-y-0.5 text-right">
                      <p
                        className={cn(
                          'tabular truncate font-mono text-[11px] font-semibold',
                          tone === 'profit' && 'text-profit',
                          tone === 'loss' && 'text-loss',
                        )}
                      >
                        {formatCompactAmount(s.pnl.toString(), ctx)}
                      </p>
                      <p className="text-[10px] text-muted">
                        {s.trades} {s.trades === 1 ? 'trade' : 'trades'}
                      </p>
                      {advanced && (
                        <p className="tabular text-[10px] text-muted">
                          {formatFraction(s.winRate?.toString() ?? null)}
                          {s.r && ` · ${s.r.toFixed(1)}R`}
                        </p>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
            <div
              className="flex flex-col justify-center rounded-lg bg-surface-raised p-1.5 text-right"
              data-testid={`cal-week-${wi}`}
            >
              <span className="text-[10px] text-muted">Week {wi + 1}</span>
              <span
                className={cn(
                  'tabular truncate font-mono text-[11px] font-semibold',
                  week.pnl.gt(0) && 'text-profit',
                  week.pnl.lt(0) && 'text-loss',
                )}
              >
                {formatAmount(week.pnl.toString(), ctx, { signed: true })}
              </span>
              <span className="text-[10px] text-muted">{week.tradingDays} days</span>
            </div>
          </div>
        ))}
      </div>
    </WidgetFrame>
  );
}
