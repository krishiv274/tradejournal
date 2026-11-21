'use client';

import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { Suspense } from 'react';
import { Card } from '@/components/ui/surface';
import { useAccounts } from '@/lib/queries';
import { cn } from '@/lib/utils';
import { ExecutionsPanel } from './executions-panel';
import { ImportHistory } from './history';
import { ManualEntry } from './manual-entry';
import { UploadWizard } from './upload-wizard';

const TABS = [
  { id: 'upload', label: 'Upload file' },
  { id: 'manual', label: 'Add trade' },
  { id: 'executions', label: 'Executions' },
  { id: 'history', label: 'History' },
] as const;
type Tab = (typeof TABS)[number]['id'];

function ImportView() {
  const params = useSearchParams();
  const pathname = usePathname();
  const tab: Tab = (TABS.find((t) => t.id === params.get('tab'))?.id ?? 'upload') as Tab;
  const { data: accounts, isPending } = useAccounts(false);

  return (
    <div className="mx-auto max-w-6xl">
      <h1 className="text-2xl font-semibold tracking-tight md:text-3xl">Import</h1>
      <p className="mt-1 text-sm text-muted">
        Bring in fills from your broker, type trades in by hand, or fix individual executions.
      </p>

      <nav
        aria-label="Import"
        className="mt-6 flex gap-1 overflow-x-auto rounded-xl border border-border bg-surface p-1 sm:inline-flex"
      >
        {TABS.map((t) => (
          <Link
            key={t.id}
            href={`${pathname}?tab=${t.id}`}
            scroll={false}
            aria-current={tab === t.id ? 'page' : undefined}
            className={cn(
              'rounded-lg px-4 py-2 text-sm whitespace-nowrap outline-none focus-visible:ring-2 focus-visible:ring-ring',
              tab === t.id
                ? 'bg-accent text-accent-foreground shadow-[0_0_20px_-4px_var(--glow)]'
                : 'text-muted hover:bg-surface-raised hover:text-foreground',
            )}
          >
            {t.label}
          </Link>
        ))}
      </nav>

      <div key={tab} className="animate-enter mt-8">
        {!isPending && accounts?.length === 0 ? (
          <Card className="py-12 text-center">
            <p className="font-medium">Create a trading account first</p>
            <p className="mt-1 text-sm text-muted">
              Imports and trades always belong to an account.
            </p>
            <Link
              href="/settings/accounts?new=1"
              className="mt-4 inline-block text-sm text-accent hover:underline"
            >
              Create account →
            </Link>
          </Card>
        ) : accounts ? (
          <>
            {tab === 'upload' && <UploadWizard accounts={accounts} />}
            {tab === 'manual' && <ManualEntry accounts={accounts} />}
            {tab === 'executions' && <ExecutionsPanel accounts={accounts} />}
            {tab === 'history' && <ImportHistory />}
          </>
        ) : null}
      </div>
    </div>
  );
}

export default function ImportPage() {
  return (
    <Suspense>
      <ImportView />
    </Suspense>
  );
}
