'use client';

import type { AccountDto } from '@tradejournal/shared';
import {
  Archive,
  ArchiveRestore,
  Building2,
  Globe,
  MoreHorizontal,
  Pencil,
  Plus,
  Trash2,
  Wallet,
} from 'lucide-react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Field, Input } from '@/components/ui/field';
import { Menu, MenuItem } from '@/components/ui/menu';
import { Badge, Card, Skeleton } from '@/components/ui/surface';
import { toast } from '@/components/ui/toast';
import { formatMoney } from '@/lib/format';
import { PNL_LABEL } from '@/lib/labels';
import { useAccounts, useDeleteAccount, useSetArchived } from '@/lib/queries';
import { cn } from '@/lib/utils';
import { AccountFormDialog } from './account-form';
import { BrokerConnections } from './broker-connections';

const TYPE_TONE = { LIVE: 'profit', DEMO: 'neutral', PROP: 'accent' } as const;
const TYPE_LABEL = { LIVE: 'Live', DEMO: 'Demo', PROP: 'Prop' } as const;

function AccountsView() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [showArchived, setShowArchived] = useState(false);
  const [editing, setEditing] = useState<AccountDto | undefined>();
  const [deleting, setDeleting] = useState<AccountDto | undefined>();
  const creating = params.get('new') === '1';
  const { data: accounts, isPending } = useAccounts(showArchived);
  const setArchived = useSetArchived();

  const openCreate = () => router.replace(`${pathname}?new=1`, { scroll: false });
  const closeCreate = () => router.replace(pathname, { scroll: false });

  // Result of a broker OAuth round trip (?connected=zerodha / ?connectError=…).
  const connected = params.get('connected');
  const connectError = params.get('connectError');
  useEffect(() => {
    if (!connected && !connectError) return;
    if (connected)
      toast(`${connected[0]!.toUpperCase()}${connected.slice(1)} connected — first sync done`);
    else toast(connectError!, 'error');
    router.replace(pathname, { scroll: false });
  }, [connected, connectError, pathname, router]);

  function toggleArchive(a: AccountDto) {
    const archived = !a.archivedAt;
    setArchived.mutate(
      { id: a.id, archived },
      {
        onSuccess: () =>
          toast(archived ? `${a.name} archived — hidden from dashboards` : `${a.name} restored`),
        onError: () => toast('Could not update the account', 'error'),
      },
    );
  }

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-semibold">Trading accounts</h2>
          <p className="text-sm text-muted">
            Archived accounts keep their trades but are left out of dashboards and reports.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <label className="flex cursor-pointer items-center gap-2 text-sm text-muted select-none">
            <span
              className={cn(
                'relative h-5 w-9 rounded-full border border-border transition-colors',
                showArchived ? 'bg-accent' : 'bg-surface-raised',
              )}
            >
              <span
                className={cn(
                  'absolute top-0.5 left-0.5 h-3.5 w-3.5 rounded-full bg-foreground transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]',
                  showArchived && 'translate-x-4 bg-accent-foreground',
                )}
              />
            </span>
            <input
              type="checkbox"
              className="sr-only"
              checked={showArchived}
              onChange={(e) => setShowArchived(e.target.checked)}
            />
            Show archived
          </label>
          <Button onClick={openCreate} data-testid="new-account">
            <Plus className="h-4 w-4" aria-hidden="true" /> New account
          </Button>
        </div>
      </div>

      <div className="mt-6 grid gap-4 md:grid-cols-2" data-testid="account-list">
        {isPending &&
          [0, 1].map((i) => (
            <Card key={i} className="flex flex-col gap-3">
              <Skeleton className="h-5 w-40" />
              <Skeleton className="h-4 w-56" />
              <Skeleton className="h-8 w-28" />
            </Card>
          ))}
        {accounts?.map((a, i) => (
          <AccountCard
            key={a.id}
            account={a}
            index={i}
            onEdit={() => setEditing(a)}
            onArchive={() => toggleArchive(a)}
            onDelete={() => setDeleting(a)}
          />
        ))}
      </div>

      {accounts && accounts.length === 0 && (
        <Card className="animate-pop flex flex-col items-center gap-3 border-dashed py-14 text-center">
          <span className="rounded-full bg-accent-soft p-3 text-accent shadow-[0_0_30px_var(--glow)]">
            <Wallet className="h-6 w-6" aria-hidden="true" />
          </span>
          <p className="font-medium">No accounts yet</p>
          <p className="max-w-sm text-sm text-muted">
            Add a broker, demo or prop-firm account to start journaling its trades.
          </p>
          <Button onClick={openCreate} className="mt-2">
            <Plus className="h-4 w-4" aria-hidden="true" /> Create your first account
          </Button>
        </Card>
      )}

      {creating && <AccountFormDialog open onClose={closeCreate} />}
      {editing && (
        <AccountFormDialog open account={editing} onClose={() => setEditing(undefined)} />
      )}
      {deleting && <DeleteDialog account={deleting} onClose={() => setDeleting(undefined)} />}
    </div>
  );
}

function AccountCard({
  account: a,
  index,
  onEdit,
  onArchive,
  onDelete,
}: {
  account: AccountDto;
  index: number;
  onEdit: () => void;
  onArchive: () => void;
  onDelete: () => void;
}) {
  const archived = Boolean(a.archivedAt);
  return (
    <Card
      data-testid="account-card"
      data-archived={archived}
      style={{ animationDelay: `${Math.min(index, 6) * 45}ms` }}
      className={cn(
        'animate-pop group relative flex flex-col gap-4 overflow-hidden hover:-translate-y-0.5 hover:border-accent/40 hover:shadow-[0_0_48px_-16px_var(--glow)]',
        'transition-[transform,border-color,box-shadow,opacity] duration-300',
        archived && 'opacity-60 hover:opacity-90',
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="truncate font-semibold">{a.name}</h3>
            <Badge tone={TYPE_TONE[a.type]}>{TYPE_LABEL[a.type]}</Badge>
            {archived && <Badge tone="warning">Archived</Badge>}
            {a.status !== 'ACTIVE' && !archived && <Badge>{a.status.toLowerCase()}</Badge>}
          </div>
          <p className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
            {a.broker && (
              <span className="inline-flex items-center gap-1">
                <Building2 className="h-3.5 w-3.5" aria-hidden="true" /> {a.broker}
              </span>
            )}
            <span className="inline-flex items-center gap-1">
              <Globe className="h-3.5 w-3.5" aria-hidden="true" /> {a.timezone.replace(/_/g, ' ')}
            </span>
          </p>
        </div>
        <Menu
          trigger={(props) => (
            <Button
              variant="ghost"
              size="icon"
              aria-label={`Actions for ${a.name}`}
              {...props}
              className="-mt-1 -mr-2"
            >
              <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
            </Button>
          )}
        >
          {(close) => (
            <>
              <MenuItem
                onSelect={() => {
                  close();
                  onEdit();
                }}
              >
                <Pencil className="h-4 w-4 text-muted" aria-hidden="true" /> Edit
              </MenuItem>
              <MenuItem
                onSelect={() => {
                  close();
                  onArchive();
                }}
              >
                {archived ? (
                  <ArchiveRestore className="h-4 w-4 text-muted" aria-hidden="true" />
                ) : (
                  <Archive className="h-4 w-4 text-muted" aria-hidden="true" />
                )}
                {archived ? 'Unarchive' : 'Archive'}
              </MenuItem>
              <div className="my-1 h-px bg-border" />
              <MenuItem
                tone="danger"
                onSelect={() => {
                  close();
                  onDelete();
                }}
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" /> Delete
              </MenuItem>
            </>
          )}
        </Menu>
      </div>

      <div className="grid grid-cols-3 gap-3 border-t border-border pt-4 text-sm">
        <div>
          <p className="text-[11px] tracking-wide text-muted uppercase">Starting</p>
          <p className="tabular mt-0.5 font-mono font-medium">
            {formatMoney(a.initialBalance, a.currency)}
          </p>
        </div>
        <div>
          <p className="text-[11px] tracking-wide text-muted uppercase">Trades</p>
          <p className="tabular mt-0.5 font-mono font-medium">{a.tradeCount}</p>
        </div>
        <div>
          <p className="text-[11px] tracking-wide text-muted uppercase">P&amp;L method</p>
          <p className="mt-0.5 font-medium">{PNL_LABEL[a.pnlMethod]}</p>
        </div>
      </div>
      {!archived && <BrokerConnections account={a} />}
    </Card>
  );
}

function DeleteDialog({ account, onClose }: { account: AccountDto; onClose: () => void }) {
  const del = useDeleteAccount();
  const [typed, setTyped] = useState('');
  const matches = typed.trim() === account.name;

  return (
    <Dialog
      open
      onClose={onClose}
      title="Delete account?"
      description={
        <>
          This permanently deletes <strong className="text-foreground">{account.name}</strong> and
          its {account.tradeCount} trade{account.tradeCount === 1 ? '' : 's'}. To keep the data but
          hide it, archive the account instead.
        </>
      }
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!matches) return;
          onClose();
          del.mutate(account.id, {
            onSuccess: () => toast(`${account.name} deleted`),
            onError: () => toast('Could not delete the account', 'error'),
          });
        }}
        className="grid gap-5"
      >
        <Field label={`Type "${account.name}" to confirm`}>
          {(p) => (
            <Input
              {...p}
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              autoComplete="off"
            />
          )}
        </Field>
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" variant="danger" disabled={!matches}>
            Delete permanently
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

export default function AccountsPage() {
  return (
    <Suspense>
      <AccountsView />
    </Suspense>
  );
}
