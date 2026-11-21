'use client';

import type { AccountDto, ConnectionDto } from '@tradejournal/shared';
import { AlertTriangle, Link2, Pause, Play, RefreshCw, Unplug } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/surface';
import { toast } from '@/components/ui/toast';
import { useBrokers, useConnectionActions, useConnections } from '@/lib/import-queries';

function ago(iso: string | null): string {
  if (!iso) return 'never';
  const mins = Math.round((Date.now() - new Date(iso).getTime()) / 60_000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.round(mins / 60);
  return hours < 24
    ? `${hours} h ago`
    : new Date(iso).toLocaleDateString('en-GB', { dateStyle: 'medium' });
}

/**
 * Broker API sync for one account: connect (OAuth redirect), status, last error,
 * sync now, pause and disconnect. Only brokers with server credentials can connect.
 */
export function BrokerConnections({ account }: { account: AccountDto }) {
  const { data: brokers } = useBrokers();
  const { data: connections } = useConnections(account.id);
  const actions = useConnectionActions(account.id);
  const connected = new Set(connections?.map((c) => c.broker));
  // Only brokers that can hold this account's currency (Zerodha/Upstox → INR).
  const available = (brokers ?? []).filter(
    (b) => !connected.has(b.id) && b.currencies.includes(account.currency),
  );
  if (!brokers || (available.length === 0 && !connections?.length)) return null;

  function connect(broker: string) {
    actions.authorize.mutate(broker, {
      onSuccess: ({ url }) => {
        window.location.href = url;
      },
      onError: () => toast('Could not start the broker login', 'error'),
    });
  }

  return (
    <div
      className="flex flex-col gap-2 border-t border-border pt-4"
      data-testid="broker-connections"
    >
      <p className="text-[11px] tracking-wide text-muted uppercase">Broker sync</p>
      {connections?.map((c) => (
        <ConnectionRow
          key={c.id}
          connection={c}
          label={brokers.find((b) => b.id === c.broker)?.label ?? c.broker}
          actions={actions}
        />
      ))}
      {available.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {available.map((b) => (
            <Button
              key={b.id}
              size="sm"
              variant="outline"
              disabled={!b.configured}
              loading={actions.authorize.isPending && actions.authorize.variables === b.id}
              title={b.configured ? undefined : 'API credentials are not configured on this server'}
              onClick={() => connect(b.id)}
            >
              <Link2 className="h-3.5 w-3.5" aria-hidden="true" /> Connect {b.label.split(' (')[0]}
            </Button>
          ))}
        </div>
      )}
    </div>
  );
}

function ConnectionRow({
  connection: c,
  label,
  actions,
}: {
  connection: ConnectionDto;
  label: string;
  actions: ReturnType<typeof useConnectionActions>;
}) {
  const syncing = actions.sync.isPending && actions.sync.variables === c.id;
  return (
    <div
      className="animate-pop rounded-lg border border-border bg-surface-raised/40 p-3"
      data-testid="connection"
      data-status={c.status}
    >
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm font-medium">{label}</span>
        <Badge tone={c.status === 'ACTIVE' ? 'profit' : c.status === 'ERROR' ? 'loss' : 'neutral'}>
          {c.status === 'ACTIVE' ? (c.syncEnabled ? 'syncing' : 'paused') : c.status.toLowerCase()}
        </Badge>
        {c.externalAccountId && <span className="text-xs text-muted">{c.externalAccountId}</span>}
        <span className="ml-auto text-xs text-muted">Last sync {ago(c.lastSyncAt)}</span>
      </div>
      {c.lastError && (
        <p className="animate-fade mt-2 flex items-start gap-2 text-xs text-loss" role="alert">
          <AlertTriangle className="mt-px h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          {c.lastError}
        </p>
      )}
      <div className="mt-2 flex flex-wrap gap-1">
        <Button
          size="sm"
          variant="ghost"
          loading={syncing}
          onClick={() =>
            actions.sync.mutate(c.id, {
              onSuccess: (r) =>
                toast(
                  r.status === 'ERROR' ? 'Sync failed — see the message' : 'Synced',
                  r.status === 'ERROR' ? 'error' : 'success',
                ),
            })
          }
        >
          {!syncing && <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />} Sync now
        </Button>
        <Button
          size="sm"
          variant="ghost"
          onClick={() => actions.toggle.mutate({ id: c.id, syncEnabled: !c.syncEnabled })}
        >
          {c.syncEnabled ? (
            <Pause className="h-3.5 w-3.5" aria-hidden="true" />
          ) : (
            <Play className="h-3.5 w-3.5" aria-hidden="true" />
          )}
          {c.syncEnabled ? 'Pause' : 'Resume'}
        </Button>
        <Button
          size="sm"
          variant="ghost"
          className="text-loss hover:text-loss"
          onClick={() =>
            actions.disconnect.mutate(c.id, { onSuccess: () => toast(`${label} disconnected`) })
          }
        >
          <Unplug className="h-3.5 w-3.5" aria-hidden="true" /> Disconnect
        </Button>
      </div>
    </div>
  );
}
