'use client';

import type { DashboardDto } from '@tradejournal/shared';
import { useId, useState, type ReactNode } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  formatAmount,
  formatAxis,
  formatFraction,
  toChartNumber,
  type FormatContext,
} from '@/lib/dashboard-format';
import { EmptyWidget, Segmented, WidgetFrame } from './widget-frame';

const AXIS = { fontSize: 11, fill: 'var(--muted)' } as const;

const shortDate = (iso: string) =>
  new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }).format(
    new Date(iso.length === 10 ? `${iso}T00:00:00Z` : iso),
  );

/** Tooltip card: label line plus rows of name → formatted value strings. */
function TipCard({ title, rows }: { title: string; rows: [string, ReactNode][] }) {
  return (
    <div className="rounded-lg border border-border bg-surface px-3 py-2 text-xs shadow-lg">
      <p className="mb-1 font-medium">{title}</p>
      {rows.map(([k, v]) => (
        <p key={k} className="tabular flex justify-between gap-4 text-muted">
          <span>{k}</span>
          <span className="font-mono text-foreground">{v}</span>
        </p>
      ))}
    </div>
  );
}

type TipProps<T> = { active?: boolean; payload?: readonly { payload?: T }[] };
const rowOf = <T,>(p: TipProps<T>): T | undefined =>
  p.active ? (p.payload?.[0]?.payload as T | undefined) : undefined;

/**
 * Where the 0 line sits in a vertical gradient over [min, max], so an area is profit-
 * coloured above zero and loss-coloured below it.
 */
function zeroOffset(values: number[]): number {
  const max = Math.max(...values, 0);
  const min = Math.min(...values, 0);
  return max === min ? 1 : max / (max - min);
}

function SignedArea({
  data,
  valueKey,
  ctx,
  label,
}: {
  data: { x: string; y: number; raw: string; date: string }[];
  valueKey: 'y';
  ctx: FormatContext;
  label: string;
}) {
  const id = useId().replace(/:/g, '');
  const off = zeroOffset(data.map((d) => d.y));
  return (
    <ResponsiveContainer width="100%" height="100%">
      <AreaChart data={data} margin={{ top: 4, right: 8, bottom: 0, left: 0 }}>
        <defs>
          <linearGradient id={`fill-${id}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset={0} stopColor="var(--profit)" stopOpacity={0.35} />
            <stop offset={off} stopColor="var(--profit)" stopOpacity={0.04} />
            <stop offset={off} stopColor="var(--loss)" stopOpacity={0.04} />
            <stop offset={1} stopColor="var(--loss)" stopOpacity={0.35} />
          </linearGradient>
          <linearGradient id={`line-${id}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset={off} stopColor="var(--profit)" />
            <stop offset={off} stopColor="var(--loss)" />
          </linearGradient>
        </defs>
        <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" vertical={false} />
        <XAxis dataKey="x" tick={AXIS} tickLine={false} axisLine={false} minTickGap={24} />
        <YAxis
          tick={AXIS}
          tickLine={false}
          axisLine={false}
          width={ctx.privacy && ctx.unit === 'currency' ? 8 : 56}
          tickFormatter={(v: number) => formatAxis(v, ctx)}
        />
        <ReferenceLine y={0} stroke="var(--border)" />
        <Tooltip
          cursor={{ stroke: 'var(--accent)', strokeOpacity: 0.4 }}
          content={(p: TipProps<(typeof data)[number]>) => {
            const row = rowOf(p);
            return row ? (
              <TipCard
                title={shortDate(row.date)}
                rows={[[label, formatAmount(row.raw, ctx, { signed: true })]]}
              />
            ) : null;
          }}
        />
        <Area
          type="monotone"
          dataKey={valueKey}
          stroke={`url(#line-${id})`}
          strokeWidth={2}
          fill={`url(#fill-${id})`}
          isAnimationActive={false}
        />
      </AreaChart>
    </ResponsiveContainer>
  );
}

export function CumulativePnlWidget({ d, ctx }: { d: DashboardDto; ctx: FormatContext }) {
  const data = d.daily.map((x) => ({
    x: shortDate(x.date),
    date: x.date,
    y: toChartNumber(x.cumulative),
    raw: x.cumulative,
  }));
  return (
    <WidgetFrame title="Cumulative P&L" subtitle="Running total by day">
      {data.length ? (
        <SignedArea data={data} valueKey="y" ctx={ctx} label="Cumulative" />
      ) : (
        <EmptyWidget>No closed trades in this range.</EmptyWidget>
      )}
    </WidgetFrame>
  );
}

export function EquityCurveWidget({ d, ctx }: { d: DashboardDto; ctx: FormatContext }) {
  const data = d.equity.map((p) => ({
    x: shortDate(p.at),
    date: p.at,
    y: toChartNumber(p.equity),
    raw: p.equity,
  }));
  const id = useId().replace(/:/g, '');
  return (
    <WidgetFrame
      title="Equity curve"
      subtitle={
        ctx.unit === 'currency'
          ? `Starting balance ${formatAmount(d.initialBalance, ctx)}, per trade`
          : 'Per trade'
      }
    >
      {data.length ? (
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={data} margin={{ top: 4, right: 8, bottom: 0, left: 0 }}>
            <defs>
              <linearGradient id={`eq-${id}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset={0} stopColor="var(--accent)" stopOpacity={0.35} />
                <stop offset={1} stopColor="var(--accent)" stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" vertical={false} />
            <XAxis dataKey="x" tick={AXIS} tickLine={false} axisLine={false} minTickGap={24} />
            <YAxis
              tick={AXIS}
              tickLine={false}
              axisLine={false}
              domain={['auto', 'auto']}
              width={ctx.privacy && ctx.unit === 'currency' ? 8 : 56}
              tickFormatter={(v: number) => formatAxis(v, ctx)}
            />
            <Tooltip
              cursor={{ stroke: 'var(--accent)', strokeOpacity: 0.4 }}
              content={(p: TipProps<(typeof data)[number]>) => {
                const row = rowOf(p);
                return row ? (
                  <TipCard
                    title={shortDate(row.date)}
                    rows={[['Equity', formatAmount(row.raw, ctx)]]}
                  />
                ) : null;
              }}
            />
            <Area
              type="monotone"
              dataKey="y"
              stroke="var(--accent)"
              strokeWidth={2}
              fill={`url(#eq-${id})`}
              isAnimationActive={false}
            />
          </AreaChart>
        </ResponsiveContainer>
      ) : (
        <EmptyWidget>No closed trades in this range.</EmptyWidget>
      )}
    </WidgetFrame>
  );
}

export function DrawdownWidget({ d, ctx }: { d: DashboardDto; ctx: FormatContext }) {
  const data = d.equity.map((p) => ({
    x: shortDate(p.at),
    date: p.at,
    y: -toChartNumber(p.drawdown),
    raw: p.drawdown,
  }));
  return (
    <WidgetFrame
      title="Drawdown"
      subtitle={`Max ${formatAmount(d.kpis.maxDrawdown, ctx)} · now ${formatAmount(
        d.equity.at(-1)?.drawdown ?? '0',
        ctx,
      )}`}
    >
      {data.length ? (
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={data} margin={{ top: 4, right: 8, bottom: 0, left: 0 }}>
            <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" vertical={false} />
            <XAxis dataKey="x" tick={AXIS} tickLine={false} axisLine={false} minTickGap={24} />
            <YAxis
              tick={AXIS}
              tickLine={false}
              axisLine={false}
              width={ctx.privacy && ctx.unit === 'currency' ? 8 : 56}
              tickFormatter={(v: number) => formatAxis(v, ctx)}
            />
            <Tooltip
              cursor={{ stroke: 'var(--loss)', strokeOpacity: 0.4 }}
              content={(p: TipProps<(typeof data)[number]>) => {
                const row = rowOf(p);
                return row ? (
                  <TipCard
                    title={shortDate(row.date)}
                    rows={[['Below peak', formatAmount(row.raw, ctx)]]}
                  />
                ) : null;
              }}
            />
            <Area
              type="stepAfter"
              dataKey="y"
              stroke="var(--loss)"
              strokeWidth={1.5}
              fill="var(--loss)"
              fillOpacity={0.18}
              isAnimationActive={false}
            />
          </AreaChart>
        </ResponsiveContainer>
      ) : (
        <EmptyWidget>No closed trades in this range.</EmptyWidget>
      )}
    </WidgetFrame>
  );
}

export function DailyPnlWidget({ d, ctx }: { d: DashboardDto; ctx: FormatContext }) {
  const data = d.daily.map((x) => ({
    x: shortDate(x.date),
    date: x.date,
    y: toChartNumber(x.pnl),
    raw: x.pnl,
    trades: x.trades,
  }));
  return (
    <WidgetFrame title="Daily P&L" subtitle={`${data.length} trading days`}>
      {data.length ? (
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 4, right: 8, bottom: 0, left: 0 }}>
            <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" vertical={false} />
            <XAxis dataKey="x" tick={AXIS} tickLine={false} axisLine={false} minTickGap={24} />
            <YAxis
              tick={AXIS}
              tickLine={false}
              axisLine={false}
              width={ctx.privacy && ctx.unit === 'currency' ? 8 : 56}
              tickFormatter={(v: number) => formatAxis(v, ctx)}
            />
            <ReferenceLine y={0} stroke="var(--border)" />
            <Tooltip
              cursor={{ fill: 'var(--surface-raised)' }}
              content={(p: TipProps<(typeof data)[number]>) => {
                const row = rowOf(p);
                return row ? (
                  <TipCard
                    title={shortDate(row.date)}
                    rows={[
                      ['P&L', formatAmount(row.raw, ctx, { signed: true })],
                      ['Trades', row.trades],
                    ]}
                  />
                ) : null;
              }}
            />
            <Bar dataKey="y" radius={[3, 3, 0, 0]} isAnimationActive={false}>
              {data.map((row) => (
                <Cell key={row.date} fill={row.y >= 0 ? 'var(--profit)' : 'var(--loss)'} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      ) : (
        <EmptyWidget>No closed trades in this range.</EmptyWidget>
      )}
    </WidgetFrame>
  );
}

type DistributionView = 'pnl' | 'r' | 'dayOfWeek' | 'hour' | 'duration';
const WEEKDAYS = ['', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export function DistributionWidget({ d, ctx }: { d: DashboardDto; ctx: FormatContext }) {
  const [view, setView] = useState<DistributionView>('pnl');
  const dist = d.distributions;

  const histogram = (bins: DashboardDto['distributions']['pnl'], fmt: (v: string) => string) =>
    bins.map((b) => ({
      x: fmt(b.from),
      y: b.count,
      tone: toChartNumber(b.from) >= 0 ? 'profit' : 'loss',
      rows: [
        ['Range', `${fmt(b.from)} to ${fmt(b.to)}`],
        ['Trades', b.count],
      ] as [string, ReactNode][],
    }));
  const buckets = (
    list: readonly (Omit<DashboardDto['distributions']['hour'][number], 'key'> & {
      key: number | string;
    })[],
    label: (k: number | string) => string,
  ) =>
    list.map((b) => ({
      x: label(b.key),
      y: toChartNumber(b.netPnl),
      tone: toChartNumber(b.netPnl) >= 0 ? 'profit' : 'loss',
      rows: [
        ['P&L', formatAmount(b.netPnl, ctx, { signed: true })],
        ['Trades', b.trades],
        ['Win %', formatFraction(b.winRate)],
      ] as [string, ReactNode][],
    }));

  const data =
    view === 'pnl'
      ? histogram(dist.pnl, (v) => formatAmount(v, ctx))
      : view === 'r'
        ? histogram(dist.r, (v) => `${v}R`)
        : view === 'dayOfWeek'
          ? buckets(dist.dayOfWeek, (k) => WEEKDAYS[Number(k)] ?? String(k))
          : view === 'hour'
            ? buckets(dist.hour, (k) => `${String(k).padStart(2, '0')}:00`)
            : buckets(dist.duration, (k) => String(k));
  const counts = view === 'pnl' || view === 'r';

  return (
    <WidgetFrame
      title="Distribution"
      actions={
        <Segmented
          label="Distribution"
          value={view}
          onChange={setView}
          options={[
            { value: 'pnl', label: 'P&L' },
            { value: 'r', label: 'R' },
            { value: 'dayOfWeek', label: 'Day' },
            { value: 'hour', label: 'Hour' },
            { value: 'duration', label: 'Hold' },
          ]}
        />
      }
    >
      {data.length ? (
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 4, right: 8, bottom: 0, left: 0 }}>
            <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" vertical={false} />
            <XAxis
              dataKey="x"
              tick={AXIS}
              tickLine={false}
              axisLine={false}
              interval="preserveStartEnd"
            />
            <YAxis
              tick={AXIS}
              tickLine={false}
              axisLine={false}
              allowDecimals={false}
              width={counts ? 32 : ctx.privacy && ctx.unit === 'currency' ? 8 : 56}
              tickFormatter={(v: number) => (counts ? String(v) : formatAxis(v, ctx))}
            />
            <Tooltip
              cursor={{ fill: 'var(--surface-raised)' }}
              content={(p: TipProps<(typeof data)[number]>) => {
                const row = rowOf(p);
                return row ? <TipCard title={row.x} rows={row.rows} /> : null;
              }}
            />
            <Bar dataKey="y" radius={[3, 3, 0, 0]} isAnimationActive={false}>
              {data.map((row, i) => (
                <Cell
                  key={i}
                  fill={
                    counts && view === 'pnl' && ctx.privacy && ctx.unit === 'currency'
                      ? 'var(--accent)'
                      : row.tone === 'profit'
                        ? 'var(--profit)'
                        : 'var(--loss)'
                  }
                />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      ) : (
        <EmptyWidget>
          {view === 'r' ? 'No trades with an R-multiple yet.' : 'No closed trades in this range.'}
        </EmptyWidget>
      )}
    </WidgetFrame>
  );
}
