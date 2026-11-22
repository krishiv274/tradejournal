'use client';

import { money } from '@tradejournal/core/money';
import type { DashboardDto, DashboardOptions } from '@tradejournal/shared';
import {
  Cell,
  Pie,
  PieChart,
  PolarAngleAxis,
  PolarGrid,
  Radar,
  RadarChart,
  ResponsiveContainer,
} from 'recharts';
import {
  formatAmount,
  formatDecimal,
  formatFraction,
  type FormatContext,
} from '@/lib/dashboard-format';
import { cn } from '@/lib/utils';
import { EmptyWidget, WidgetFrame } from './widget-frame';

const EDGE_LABELS: Record<string, string> = {
  profitFactor: 'Profit factor',
  avgWinLoss: 'Win/loss',
  maxDrawdown: 'Drawdown',
  winRate: 'Win %',
  recoveryFactor: 'Recovery',
  consistency: 'Consistency',
};

export function EdgeScoreWidget({ d }: { d: DashboardDto }) {
  const data = d.edge.components.map((c) => ({
    axis: EDGE_LABELS[c.key] ?? c.key,
    value: Number(c.subscore),
    weight: c.weight,
  }));
  const score = money(d.edge.score);
  const pct = Math.min(100, Math.max(0, Number(d.edge.score)));
  return (
    <WidgetFrame title="Edge Score" subtitle="Six weighted parts, 0–100">
      {d.tradeCount ? (
        <div className="flex h-full flex-col">
          <div className="min-h-0 flex-1">
            <ResponsiveContainer width="100%" height="100%">
              <RadarChart data={data} outerRadius="72%">
                <PolarGrid stroke="var(--border)" />
                <PolarAngleAxis dataKey="axis" tick={{ fontSize: 10, fill: 'var(--muted)' }} />
                <Radar
                  dataKey="value"
                  stroke="var(--accent)"
                  fill="var(--accent)"
                  fillOpacity={0.3}
                  isAnimationActive={false}
                />
              </RadarChart>
            </ResponsiveContainer>
          </div>
          <div className="flex items-center gap-3">
            <span
              className="tabular font-mono text-2xl font-semibold text-accent"
              data-testid="edge-score"
            >
              {score.toFixed(1)}
            </span>
            <div className="h-2 flex-1 overflow-hidden rounded-full bg-surface-raised">
              <div
                className="h-full rounded-full bg-[linear-gradient(90deg,var(--loss),var(--warning),var(--profit))]"
                style={{ width: `${pct}%` }}
              />
            </div>
          </div>
        </div>
      ) : (
        <EmptyWidget>Close a trade to get a score.</EmptyWidget>
      )}
    </WidgetFrame>
  );
}

export function WinLossWidget({ d, ctx }: { d: DashboardDto; ctx: FormatContext }) {
  const w = d.winLoss;
  const slices = [
    { name: 'Wins', value: w.winners, color: 'var(--profit)' },
    { name: 'Losses', value: w.losers, color: 'var(--loss)' },
    { name: 'Break-even', value: w.breakeven, color: 'var(--muted)' },
  ].filter((s) => s.value > 0);
  const avgWin = w.avgWin ? Number(w.avgWin) : 0;
  const avgLoss = w.avgLoss ? Number(w.avgLoss) : 0;
  const scale = Math.max(avgWin, avgLoss, 1e-9);
  return (
    <WidgetFrame title="Win vs loss" subtitle={`Win % ${formatFraction(d.kpis.winRate)}`}>
      {slices.length ? (
        <div className="grid h-full grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)] items-center gap-4">
          <div className="relative h-full min-h-28">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={slices}
                  dataKey="value"
                  nameKey="name"
                  innerRadius="62%"
                  outerRadius="90%"
                  paddingAngle={2}
                  stroke="none"
                  isAnimationActive={false}
                >
                  {slices.map((s) => (
                    <Cell key={s.name} fill={s.color} />
                  ))}
                </Pie>
              </PieChart>
            </ResponsiveContainer>
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
              <span className="tabular font-mono text-lg font-semibold">{d.tradeCount}</span>
              <span className="text-[10px] text-muted">trades</span>
            </div>
          </div>
          <dl className="space-y-3 text-xs">
            <Row label={`${w.winners} wins`} tone="profit" />
            <Row label={`${w.losers} losses`} tone="loss" />
            {w.breakeven > 0 && <Row label={`${w.breakeven} break-even`} />}
            <div className="space-y-1.5 pt-1">
              <Bar
                label="Avg win"
                value={formatAmount(w.avgWin, ctx)}
                pct={(avgWin / scale) * 100}
                tone="profit"
              />
              <Bar
                label="Avg loss"
                value={formatAmount(w.avgLoss, ctx)}
                pct={(avgLoss / scale) * 100}
                tone="loss"
              />
            </div>
          </dl>
        </div>
      ) : (
        <EmptyWidget>No closed trades in this range.</EmptyWidget>
      )}
    </WidgetFrame>
  );
}

function Row({ label, tone }: { label: string; tone?: 'profit' | 'loss' }) {
  return (
    <div className="flex items-center gap-2">
      <span
        className={cn(
          'h-2 w-2 rounded-full bg-muted',
          tone === 'profit' && 'bg-profit',
          tone === 'loss' && 'bg-loss',
        )}
      />
      <span>{label}</span>
    </div>
  );
}

function Bar({
  label,
  value,
  pct,
  tone,
}: {
  label: string;
  value: string;
  pct: number;
  tone: 'profit' | 'loss';
}) {
  return (
    <div>
      <div className="flex justify-between text-muted">
        <span>{label}</span>
        <span className="tabular font-mono text-foreground">{value}</span>
      </div>
      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-surface-raised">
        <div
          className={cn('h-full rounded-full', tone === 'profit' ? 'bg-profit' : 'bg-loss')}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}

/** Rule adherence heatmap: one cell per day for the last 12 weeks, Monday first. */
export function ProgressWidget({ d, today }: { d: DashboardDto; today: string }) {
  const { rules, days } = d.progress;
  const byDate = new Map(days.map((x) => [x.date, x]));
  const end = new Date(`${today}T00:00:00Z`);
  // Align the last column to the current week (Mon–Sun).
  const endOfWeek = new Date(end.getTime() + (7 - ((end.getUTCDay() + 6) % 7) - 1) * 86_400_000);
  const cells = Array.from({ length: 84 }, (_, i) => {
    const at = new Date(endOfWeek.getTime() - (83 - i) * 86_400_000);
    const date = at.toISOString().slice(0, 10);
    return { date, future: at > end, stat: byDate.get(date) };
  });
  const followed = days.reduce((n, x) => n + x.followed, 0);
  const total = days.reduce((n, x) => n + x.total, 0);
  const todayStat = byDate.get(today);

  return (
    <WidgetFrame
      title="Progress tracker"
      subtitle={rules.length ? `${rules.length} active rules` : 'Daily rule adherence'}
    >
      {rules.length === 0 ? (
        <EmptyWidget>
          No rules yet. Progress Tracker rules (Phase 8) will fill this heatmap with your daily
          adherence.
        </EmptyWidget>
      ) : (
        <div className="flex h-full flex-col gap-3">
          <div className="grid grid-cols-2 gap-2 text-xs">
            <Stat
              label="Today"
              value={todayStat ? `${todayStat.followed}/${todayStat.total}` : '—'}
            />
            <Stat
              label="Adherence"
              value={
                total ? formatFraction(money(String(followed)).dividedBy(total).toString()) : '—'
              }
            />
          </div>
          <div
            className="grid grid-flow-col grid-rows-7 gap-1 self-start"
            aria-label="Rule adherence, last 12 weeks"
            role="img"
          >
            {cells.map((c) => {
              const ratio = c.stat ? c.stat.followed / c.stat.total : null;
              return (
                <span
                  key={c.date}
                  title={c.stat ? `${c.date}: ${c.stat.followed}/${c.stat.total} rules` : c.date}
                  className={cn(
                    'h-3 w-3 rounded-[3px]',
                    c.future ? 'bg-transparent' : 'bg-surface-raised',
                  )}
                  style={
                    ratio !== null
                      ? {
                          backgroundColor: `color-mix(in oklch, var(--accent) ${Math.round(20 + ratio * 80)}%, var(--surface-raised))`,
                        }
                      : undefined
                  }
                />
              );
            })}
          </div>
          <ul className="min-h-0 flex-1 space-y-1 overflow-auto text-xs text-muted">
            {rules.map((r) => (
              <li key={r.id} className="truncate">
                • {r.name}
              </li>
            ))}
          </ul>
        </div>
      )}
    </WidgetFrame>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg bg-surface-raised px-2.5 py-2">
      <p className="text-[10px] text-muted uppercase">{label}</p>
      <p className="tabular font-mono text-sm font-semibold">{value}</p>
    </div>
  );
}

export function TradesWidget({
  d,
  ctx,
  options,
}: {
  d: DashboardDto;
  ctx: FormatContext;
  options: DashboardOptions | undefined;
}) {
  const accountName = new Map(options?.accounts.map((a) => [a.id, a.name]));
  const fmtDate = new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    timeZone: d.timeZone,
  });
  return (
    <WidgetFrame
      title="Recent trades"
      subtitle={`Last ${d.recent.length} closed`}
      bodyClassName="overflow-auto"
    >
      {d.recent.length ? (
        <table className="w-full text-xs" data-testid="recent-trades">
          <thead className="sticky top-0 bg-surface text-left text-[11px] text-muted">
            <tr>
              <th className="py-1.5 font-medium">Closed</th>
              <th className="py-1.5 font-medium">Symbol</th>
              <th className="py-1.5 font-medium">Side</th>
              <th className="hidden py-1.5 font-medium sm:table-cell">Account</th>
              <th className="py-1.5 text-right font-medium">Result</th>
              <th className="py-1.5 text-right font-medium">R</th>
            </tr>
          </thead>
          <tbody>
            {d.recent.map((t) => {
              const v = t.value ? money(t.value) : null;
              return (
                <tr key={t.id} className="border-t border-border/60">
                  <td className="py-1.5 text-muted">{fmtDate.format(new Date(t.closedAt))}</td>
                  <td className="py-1.5 font-medium">{t.symbol}</td>
                  <td className="py-1.5 text-muted">{t.side === 'LONG' ? 'Long' : 'Short'}</td>
                  <td className="hidden truncate py-1.5 text-muted sm:table-cell">
                    {accountName.get(t.accountId) ?? '—'}
                  </td>
                  <td
                    className={cn(
                      'tabular py-1.5 text-right font-mono',
                      v?.gt(0) && 'text-profit',
                      v?.lt(0) && 'text-loss',
                    )}
                  >
                    {formatAmount(t.value, ctx, { signed: true })}
                  </td>
                  <td className="tabular py-1.5 text-right font-mono text-muted">
                    {t.rMultiple ? formatDecimal(t.rMultiple, { signed: true }) : '—'}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      ) : (
        <EmptyWidget>No closed trades in this range.</EmptyWidget>
      )}
    </WidgetFrame>
  );
}
