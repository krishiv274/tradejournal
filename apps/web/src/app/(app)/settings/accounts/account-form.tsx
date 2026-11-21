'use client';

import {
  BROKER_SUGGESTIONS,
  CURRENCIES,
  CURRENCY_CODES,
  accountCreateSchema,
  type AccountDto,
  type AccountType,
} from '@tradejournal/shared';
import { useState, type FormEvent } from 'react';
import { ChoiceCards } from '@/components/choice-cards';
import { FormError } from '@/components/auth-form';
import { TimezoneOptions } from '@/components/timezone-options';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Field, Input, Select } from '@/components/ui/field';
import { toast } from '@/components/ui/toast';
import { ApiRequestError } from '@/lib/api';
import { ACCOUNT_TYPE_CHOICES, PNL_CHOICES } from '@/lib/labels';
import { useCreateAccount, useMe, useUpdateAccount } from '@/lib/queries';

const CALENDARS = [
  { value: '', label: 'None' },
  { value: 'XNSE', label: 'NSE (India)' },
  { value: 'XBOM', label: 'BSE (India)' },
  { value: 'XNYS', label: 'NYSE (US)' },
  { value: 'XNAS', label: 'Nasdaq (US)' },
  { value: 'XCME', label: 'CME (US futures)' },
  { value: 'XLON', label: 'LSE (UK)' },
];

type Errors = Record<string, string>;

export function AccountFormDialog({
  open,
  onClose,
  account,
}: {
  open: boolean;
  onClose: () => void;
  /** Present → edit mode. */
  account?: AccountDto | undefined;
}) {
  const { data: me } = useMe();
  const create = useCreateAccount();
  const update = useUpdateAccount();
  const [type, setType] = useState<AccountType>(account?.type ?? 'LIVE');
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const editing = Boolean(account);
  const pending = create.isPending || update.isPending;

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const raw = {
      name: String(f.get('name') ?? ''),
      broker: String(f.get('broker') ?? '').trim() || null,
      type,
      currency: String(f.get('currency')),
      timezone: String(f.get('timezone')),
      pnlMethod: String(f.get('pnlMethod')),
      initialBalance: String(f.get('initialBalance') ?? '').replace(/,/g, '') || '0',
      exchangeCalendar: String(f.get('exchangeCalendar') ?? '') || null,
    };
    const parsed = accountCreateSchema.safeParse(raw);
    if (!parsed.success) {
      setErrors(Object.fromEntries(parsed.error.issues.map((i) => [String(i.path[0]), i.message])));
      return;
    }
    setErrors({});
    setFormError(null);
    try {
      if (account) {
        const { type: t, ...rest } = parsed.data;
        await update.mutateAsync({ id: account.id, input: { ...rest, type: t } });
        toast('Account updated');
      } else {
        await create.mutateAsync(parsed.data);
        toast(`${parsed.data.name} created`);
      }
      onClose();
    } catch (err) {
      if (err instanceof ApiRequestError && err.issues.length) setErrors(err.fieldErrors());
      else setFormError('Could not save the account. Please try again.');
    }
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={editing ? 'Edit account' : 'New trading account'}
      description={
        editing ? undefined : 'One per broker or prop account. You can archive it later.'
      }
      className="sm:max-w-2xl"
    >
      <form onSubmit={onSubmit} className="grid gap-5" noValidate data-testid="account-form">
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="Account name" error={errors.name}>
            {(p) => (
              <Input {...p} name="name" defaultValue={account?.name} placeholder="Zerodha · F&O" />
            )}
          </Field>
          <Field label="Broker" error={errors.broker} hint="Pick a suggestion or type your own">
            {(p) => (
              <>
                <Input
                  {...p}
                  name="broker"
                  list="broker-suggestions"
                  defaultValue={account?.broker ?? ''}
                  autoComplete="off"
                />
                <datalist id="broker-suggestions">
                  {BROKER_SUGGESTIONS.map((b) => (
                    <option key={b} value={b} />
                  ))}
                </datalist>
              </>
            )}
          </Field>
        </div>

        <ChoiceCards
          name="type"
          legend="Account type"
          value={type}
          options={ACCOUNT_TYPE_CHOICES}
          onChange={setType}
        />

        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="Currency" error={errors.currency}>
            {(p) => (
              <Select {...p} name="currency" defaultValue={account?.currency ?? me?.currency}>
                {CURRENCY_CODES.map((c) => (
                  <option key={c} value={c}>
                    {c} — {CURRENCIES[c].name}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <Field label="Time zone" error={errors.timezone}>
            {(p) => (
              <Select {...p} name="timezone" defaultValue={account?.timezone ?? me?.timezone}>
                <TimezoneOptions current={account?.timezone ?? me?.timezone} />
              </Select>
            )}
          </Field>
          <Field label="P&L method" error={errors.pnlMethod}>
            {(p) => (
              <Select
                {...p}
                name="pnlMethod"
                defaultValue={account?.pnlMethod ?? me?.defaultPnlMethod}
              >
                {PNL_CHOICES.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <Field label="Starting balance" error={errors.initialBalance}>
            {(p) => (
              <Input
                {...p}
                name="initialBalance"
                inputMode="decimal"
                defaultValue={account?.initialBalance ?? ''}
                placeholder="0.00"
                className="tabular font-mono"
              />
            )}
          </Field>
          <Field label="Exchange calendar" hint="Used for session times and holidays (Phase 2).">
            {(p) => (
              <Select {...p} name="exchangeCalendar" defaultValue={account?.exchangeCalendar ?? ''}>
                {CALENDARS.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </Select>
            )}
          </Field>
        </div>

        <FormError message={formError} />
        <div className="flex justify-end gap-2 pt-1">
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" loading={pending}>
            {editing ? 'Save changes' : 'Create account'}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
