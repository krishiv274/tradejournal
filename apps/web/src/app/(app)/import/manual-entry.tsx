'use client';

import {
  ASSET_CLASSES,
  manualTradeSchema,
  type AccountDto,
  type AssetClass,
} from '@tradejournal/shared';
import { useState, type FormEvent } from 'react';
import { AccountSelect, firstAccountId } from '@/components/account-select';
import { FormError } from '@/components/auth-form';
import { ChoiceCards } from '@/components/choice-cards';
import { Button } from '@/components/ui/button';
import { Field, Input, Select } from '@/components/ui/field';
import { Card } from '@/components/ui/surface';
import { toast } from '@/components/ui/toast';
import { ApiRequestError } from '@/lib/api';
import { useManualTrade } from '@/lib/import-queries';
import { localInputToIso } from '@/lib/local-time';

type Errors = Record<string, string>;

/** Type a whole trade in: becomes an entry fill (+ exit fill) and runs through the engine. */
export function ManualEntry({ accounts }: { accounts: AccountDto[] }) {
  const [accountId, setAccountId] = useState(firstAccountId(accounts));
  const [side, setSide] = useState<'LONG' | 'SHORT'>('LONG');
  const [closed, setClosed] = useState(true);
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const account = accounts.find((a) => a.id === accountId);
  const save = useManualTrade(accountId);

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const f = new FormData(form);
    const tz = account?.timezone ?? 'UTC';
    const value = (k: string) => String(f.get(k) ?? '').trim();
    const raw = {
      symbol: value('symbol'),
      side,
      quantity: value('quantity'),
      entryPrice: value('entryPrice'),
      entryAt: localInputToIso(value('entryAt'), tz),
      ...(closed
        ? { exitPrice: value('exitPrice'), exitAt: localInputToIso(value('exitAt'), tz) }
        : {}),
      fees: value('fees') || '0',
      multiplier: value('multiplier') || '1',
      assetClass: value('assetClass') as AssetClass,
    };
    const parsed = manualTradeSchema.safeParse(raw);
    if (!parsed.success) {
      setErrors(Object.fromEntries(parsed.error.issues.map((i) => [String(i.path[0]), i.message])));
      return;
    }
    setErrors({});
    setFormError(null);
    save.mutate(parsed.data, {
      onSuccess: () => {
        toast(`${parsed.data.symbol} ${closed ? 'trade' : 'position'} added`);
        form.reset();
      },
      onError: (err) => {
        if (err instanceof ApiRequestError && err.issues.length) setErrors(err.fieldErrors());
        else setFormError('Could not save the trade.');
      },
    });
  }

  return (
    <Card className="p-6">
      <form onSubmit={onSubmit} noValidate className="grid gap-5" data-testid="manual-form">
        <div className="grid gap-5 sm:grid-cols-3">
          <Field label="Account">
            {(p) => (
              <AccountSelect {...p} accounts={accounts} value={accountId} onChange={setAccountId} />
            )}
          </Field>
          <Field label="Symbol" error={errors.symbol}>
            {(p) => (
              <Input {...p} name="symbol" placeholder="RELIANCE, AAPL, ESZ6…" autoComplete="off" />
            )}
          </Field>
          <Field label="Asset class">
            {(p) => (
              <Select {...p} name="assetClass" defaultValue="EQUITY">
                {ASSET_CLASSES.map((c) => (
                  <option key={c} value={c}>
                    {c.charAt(0) + c.slice(1).toLowerCase()}
                  </option>
                ))}
              </Select>
            )}
          </Field>
        </div>

        <ChoiceCards
          name="side"
          legend="Direction"
          columns={2}
          value={side}
          onChange={setSide}
          options={[
            { value: 'LONG', label: 'Long', description: 'Bought first, sold to close.' },
            { value: 'SHORT', label: 'Short', description: 'Sold first, bought to cover.' },
          ]}
        />

        <div className="grid gap-5 sm:grid-cols-4">
          <Field label="Quantity" error={errors.quantity}>
            {(p) => (
              <Input {...p} name="quantity" inputMode="decimal" className="tabular font-mono" />
            )}
          </Field>
          <Field label="Multiplier" hint="Lot / point value" error={errors.multiplier}>
            {(p) => (
              <Input
                {...p}
                name="multiplier"
                inputMode="decimal"
                defaultValue="1"
                className="tabular font-mono"
              />
            )}
          </Field>
          <Field label={`Entry price`} error={errors.entryPrice}>
            {(p) => (
              <Input {...p} name="entryPrice" inputMode="decimal" className="tabular font-mono" />
            )}
          </Field>
          <Field label={`Entry time (${account?.timezone ?? 'UTC'})`} error={errors.entryAt}>
            {(p) => <Input {...p} name="entryAt" type="datetime-local" step="1" />}
          </Field>
        </div>

        <label className="flex w-fit cursor-pointer items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={closed}
            onChange={(e) => setClosed(e.target.checked)}
            className="h-4 w-4 accent-[var(--accent)]"
          />
          Trade is closed
        </label>

        {closed && (
          <div className="animate-pop grid gap-5 sm:grid-cols-4">
            <Field label="Exit price" error={errors.exitPrice}>
              {(p) => (
                <Input {...p} name="exitPrice" inputMode="decimal" className="tabular font-mono" />
              )}
            </Field>
            <Field label={`Exit time (${account?.timezone ?? 'UTC'})`} error={errors.exitAt}>
              {(p) => <Input {...p} name="exitAt" type="datetime-local" step="1" />}
            </Field>
            <Field label="Total fees" hint="Both legs" error={errors.fees}>
              {(p) => (
                <Input
                  {...p}
                  name="fees"
                  inputMode="decimal"
                  placeholder="0.00"
                  className="tabular font-mono"
                />
              )}
            </Field>
          </div>
        )}

        <FormError message={formError} />
        <div className="flex justify-end">
          <Button type="submit" size="lg" loading={save.isPending}>
            Add {closed ? 'trade' : 'open position'}
          </Button>
        </div>
      </form>
    </Card>
  );
}
