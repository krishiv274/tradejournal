'use client';

import { ArrowRight, LayoutDashboard, Wallet } from 'lucide-react';
import Link from 'next/link';
import { buttonVariants } from '@/components/ui/button';
import { Card, Skeleton } from '@/components/ui/surface';
import { formatMoney } from '@/lib/format';
import { useMe, useTradeSummary } from '@/lib/queries';
import { cn } from '@/lib/utils';

function greeting(timezone: string): string {
  const hour = Number(
    new Intl.DateTimeFormat('en-US', { hour: 'numeric', hour12: false, timeZone: timezone }).format(
      new Date(),
    ),
  );
  return hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
}

export default function DashboardPage() {
  const { data: me } = useMe();
  const { data: summary, isPending } = useTradeSummary();
  const firstName = me?.name.split(' ')[0] ?? '';

  return (
    <div className="mx-auto max-w-6xl">
      <h1 className="text-2xl font-semibold tracking-tight md:text-3xl">
        {me ? `${greeting(me.timezone)}, ${firstName}` : 'Dashboard'}
      </h1>
      <p className="mt-1 text-sm text-muted">Here&apos;s where your trading stands.</p>

      <div className="stagger mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4" data-testid="summary">
        <StatCard label="Active accounts" loading={isPending} value={summary?.accountCount} />
        <StatCard label="Closed trades" loading={isPending} value={summary?.tradeCount} />
        {(summary?.byCurrency ?? []).slice(0, 2).map((c) => (
          <StatCard
            key={c.currency}
            label={`Net P&L · ${c.currency}`}
            value={formatMoney(c.netPnl, c.currency, { signed: true })}
            tone={c.netPnl.startsWith('-') ? 'loss' : c.netPnl === '0' ? undefined : 'profit'}
            detail={`Gross ${formatMoney(c.grossPnl, c.currency, { signed: true })} · charges ${formatMoney(c.fees, c.currency)}`}
          />
        ))}
      </div>

      {summary && summary.accountCount === 0 && (
        <Card className="animate-pop mt-6 flex flex-col items-start gap-4 border-accent/40 bg-[radial-gradient(120%_120%_at_0%_0%,var(--glow),transparent_60%)] p-6 sm:flex-row sm:items-center">
          <span className="rounded-xl bg-accent-soft p-3 text-accent">
            <Wallet className="h-6 w-6" aria-hidden="true" />
          </span>
          <div className="flex-1">
            <p className="font-semibold">Add your first trading account</p>
            <p className="mt-1 text-sm text-muted">
              Each broker or prop account keeps its own currency, time zone and P&amp;L method.
            </p>
          </div>
          <Link href="/settings/accounts?new=1" className={buttonVariants()}>
            Create account <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </Card>
      )}

      <section
        data-testid="coming-soon"
        className="mt-6 flex flex-col items-center gap-3 rounded-2xl border border-dashed border-border bg-surface/60 px-6 py-16 text-center"
      >
        <span className="rounded-full bg-accent-soft p-3 text-accent shadow-[0_0_30px_var(--glow)]">
          <LayoutDashboard className="h-6 w-6" aria-hidden="true" />
        </span>
        <p className="font-medium">Full dashboard coming in Phase 4</p>
        <p className="max-w-md text-sm text-muted">
          KPIs, P&amp;L calendar, equity curve and customizable widgets.
        </p>
      </section>
    </div>
  );
}

function StatCard({
  label,
  value,
  loading,
  tone,
  detail,
}: {
  label: string;
  value: string | number | undefined;
  loading?: boolean;
  tone?: 'profit' | 'loss' | undefined;
  /** Secondary line, e.g. gross P&L and charges behind a net figure. */
  detail?: string;
}) {
  return (
    <Card className="group relative overflow-hidden hover:border-accent/40 hover:shadow-[0_0_40px_-12px_var(--glow)]">
      <p className="text-xs font-medium tracking-wide text-muted uppercase">{label}</p>
      {loading ? (
        <Skeleton className="mt-3 h-8 w-24" />
      ) : (
        <p
          className={cn(
            'tabular animate-fade mt-2 font-mono text-2xl font-semibold',
            tone === 'profit' && 'text-profit',
            tone === 'loss' && 'text-loss',
          )}
        >
          {value ?? '—'}
        </p>
      )}
      {detail && !loading && (
        <p className="tabular mt-1 text-xs text-muted" data-testid="stat-detail">
          {detail}
        </p>
      )}
    </Card>
  );
}
