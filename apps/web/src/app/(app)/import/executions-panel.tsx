'use client';

import {
  ASSET_CLASSES,
  executionInputSchema,
  type AccountDto,
  type AssetClass,
  type ExecutionDto,
} from '@tradejournal/shared';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { AccountSelect, firstAccountId } from '@/components/account-select';
import { FormError } from '@/components/auth-form';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Field, Input, Select } from '@/components/ui/field';
import { Badge, Card, Skeleton } from '@/components/ui/surface';
import { toast } from '@/components/ui/toast';
import { ApiRequestError } from '@/lib/api';
import {
  useAddExecution,
  useDeleteExecution,
  useExecutions,
  useUpdateExecution,
} from '@/lib/import-queries';
import { isoToLocalInput, localInputToIso } from '@/lib/local-time';
import { cn } from '@/lib/utils';

const SOURCE_LABEL = { IMPORT: 'import', MANUAL: 'manual', SYNC: 'sync' } as const;

/** Every fill in an account; add, edit or delete one and trades rebuild. */
export function ExecutionsPanel({ accounts }: { accounts: AccountDto[] }) {
  const [accountId, setAccountId] = useState(firstAccountId(accounts));
  const [editing, setEditing] = useState<ExecutionDto | 'new' | null>(null);
  const account = accounts.find((a) => a.id === accountId)!;
  const { data: rows, isPending, isFetching } = useExecutions(accountId);
  const del = useDeleteExecution();
  const fmt = new Intl.DateTimeFormat('en-GB', {
    timeZone: account.timezone,
    dateStyle: 'medium',
    timeStyle: 'medium',
  });

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="w-full max-w-xs">
          <Field label="Account">
            {(p) => (
              <AccountSelect {...p} accounts={accounts} value={accountId} onChange={setAccountId} />
            )}
          </Field>
        </div>
        <Button onClick={() => setEditing('new')} data-testid="add-execution">
          <Plus className="h-4 w-4" aria-hidden="true" /> Add fill
        </Button>
      </div>

      <Card
        className={cn(
          'overflow-hidden p-0 transition-opacity',
          isFetching && !isPending && 'opacity-70',
        )}
      >
        {isPending ? (
          <div className="flex flex-col gap-2 p-4">
            {[0, 1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-9 w-full" />
            ))}
          </div>
        ) : !rows?.length ? (
          <p className="px-4 py-12 text-center text-sm text-muted">
            No executions in this account yet.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm" data-testid="executions-table">
              <thead className="border-b border-border bg-surface-raised/50 text-left text-[11px] tracking-wide text-muted uppercase">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Time ({account.timezone})</th>
                  <th className="px-4 py-2.5 font-medium">Symbol</th>
                  <th className="px-4 py-2.5 font-medium">Side</th>
                  <th className="px-4 py-2.5 text-right font-medium">Qty</th>
                  <th className="px-4 py-2.5 text-right font-medium">Price</th>
                  <th className="px-4 py-2.5 text-right font-medium">Fees</th>
                  <th className="px-4 py-2.5 font-medium">Source</th>
                  <th className="px-4 py-2.5" />
                </tr>
              </thead>
              <tbody>
                {rows.map((e) => (
                  <tr
                    key={e.id}
                    className="group border-b border-border/60 last:border-0 hover:bg-surface-raised/40"
                  >
                    <td className="px-4 py-2 whitespace-nowrap text-muted">
                      {fmt.format(new Date(e.executedAt))}
                    </td>
                    <td className="px-4 py-2 font-medium">{e.symbol}</td>
                    <td className="px-4 py-2">
                      <Badge tone={e.side === 'BUY' ? 'profit' : 'loss'}>{e.side}</Badge>
                    </td>
                    <td className="tabular px-4 py-2 text-right font-mono">
                      {e.quantity}
                      {e.multiplier !== '1' && (
                        <span className="text-xs text-muted"> ×{e.multiplier}</span>
                      )}
                    </td>
                    <td className="tabular px-4 py-2 text-right font-mono">{e.price}</td>
                    <td className="tabular px-4 py-2 text-right font-mono text-muted">{e.fees}</td>
                    <td className="px-4 py-2 text-xs text-muted">{SOURCE_LABEL[e.source]}</td>
                    <td className="px-4 py-2">
                      <div className="flex justify-end gap-1 opacity-60 transition-opacity group-hover:opacity-100">
                        <Button
                          size="icon"
                          variant="ghost"
                          aria-label={`Edit ${e.symbol} fill`}
                          onClick={() => setEditing(e)}
                        >
                          <Pencil className="h-4 w-4" aria-hidden="true" />
                        </Button>
                        <Button
                          size="icon"
                          variant="ghost"
                          aria-label={`Delete ${e.symbol} fill`}
                          onClick={() =>
                            del.mutate(e.id, {
                              onSuccess: () => toast('Fill deleted — trades rebuilt'),
                              onError: () => toast('Could not delete the fill', 'error'),
                            })
                          }
                        >
                          <Trash2 className="h-4 w-4" aria-hidden="true" />
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {editing && (
        <ExecutionDialog
          accountId={accountId}
          timeZone={account.timezone}
          execution={editing === 'new' ? undefined : editing}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  );
}

function ExecutionDialog({
  accountId,
  timeZone,
  execution,
  onClose,
}: {
  accountId: string;
  timeZone: string;
  execution?: ExecutionDto | undefined;
  onClose: () => void;
}) {
  const add = useAddExecution(accountId);
  const update = useUpdateExecution();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const v = (k: string) => String(f.get(k) ?? '').trim();
    const parsed = executionInputSchema.safeParse({
      symbol: v('symbol'),
      side: v('side'),
      quantity: v('quantity'),
      price: v('price'),
      fees: v('fees') || '0',
      executedAt: localInputToIso(v('executedAt'), timeZone),
      multiplier: v('multiplier') || '1',
      assetClass: v('assetClass') as AssetClass,
    });
    if (!parsed.success) {
      setErrors(Object.fromEntries(parsed.error.issues.map((i) => [String(i.path[0]), i.message])));
      return;
    }
    const done = {
      onSuccess: () => {
        toast(execution ? 'Fill updated — trades rebuilt' : 'Fill added');
        onClose();
      },
      onError: (err: Error) => {
        if (err instanceof ApiRequestError && err.issues.length) setErrors(err.fieldErrors());
        else setFormError('Could not save the fill.');
      },
    };
    if (execution) update.mutate({ id: execution.id, input: parsed.data }, done);
    else add.mutate(parsed.data, done);
  }

  return (
    <Dialog
      open
      onClose={onClose}
      title={execution ? 'Edit fill' : 'Add fill'}
      className="sm:max-w-xl"
    >
      <form onSubmit={onSubmit} noValidate className="grid gap-4" data-testid="execution-form">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Symbol" error={errors.symbol}>
            {(p) => <Input {...p} name="symbol" defaultValue={execution?.symbol} />}
          </Field>
          <Field label="Side" error={errors.side}>
            {(p) => (
              <Select {...p} name="side" defaultValue={execution?.side ?? 'BUY'}>
                <option value="BUY">Buy</option>
                <option value="SELL">Sell</option>
              </Select>
            )}
          </Field>
          <Field label="Quantity" error={errors.quantity}>
            {(p) => (
              <Input
                {...p}
                name="quantity"
                inputMode="decimal"
                defaultValue={execution?.quantity}
                className="font-mono"
              />
            )}
          </Field>
          <Field label="Price" error={errors.price}>
            {(p) => (
              <Input
                {...p}
                name="price"
                inputMode="decimal"
                defaultValue={execution?.price}
                className="font-mono"
              />
            )}
          </Field>
          <Field label="Fees" error={errors.fees}>
            {(p) => (
              <Input
                {...p}
                name="fees"
                inputMode="decimal"
                defaultValue={execution?.fees ?? ''}
                className="font-mono"
              />
            )}
          </Field>
          <Field label="Multiplier" error={errors.multiplier}>
            {(p) => (
              <Input
                {...p}
                name="multiplier"
                inputMode="decimal"
                defaultValue={execution?.multiplier ?? '1'}
                className="font-mono"
              />
            )}
          </Field>
          <Field label={`Time (${timeZone})`} error={errors.executedAt}>
            {(p) => (
              <Input
                {...p}
                name="executedAt"
                type="datetime-local"
                step="1"
                defaultValue={execution ? isoToLocalInput(execution.executedAt, timeZone) : ''}
              />
            )}
          </Field>
          <Field label="Asset class">
            {(p) => (
              <Select {...p} name="assetClass" defaultValue={execution?.assetClass ?? 'EQUITY'}>
                {ASSET_CLASSES.map((c) => (
                  <option key={c} value={c}>
                    {c.charAt(0) + c.slice(1).toLowerCase()}
                  </option>
                ))}
              </Select>
            )}
          </Field>
        </div>
        <FormError message={formError} />
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" loading={add.isPending || update.isPending}>
            {execution ? 'Save' : 'Add fill'}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
