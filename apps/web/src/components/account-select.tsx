'use client';

import type { AccountDto } from '@tradejournal/shared';
import { Select } from '@/components/ui/field';

/** Picks one of the user's non-archived accounts. */
export function AccountSelect({
  accounts,
  value,
  onChange,
  ...props
}: {
  accounts: AccountDto[];
  value: string;
  onChange: (id: string) => void;
  id?: string;
  'aria-invalid'?: boolean;
  'aria-describedby'?: string;
}) {
  return (
    <Select {...props} value={value} onChange={(e) => onChange(e.target.value)}>
      {accounts.map((a) => (
        <option key={a.id} value={a.id}>
          {a.name} · {a.currency}
        </option>
      ))}
    </Select>
  );
}

/** Default selection: first account (stable across renders). */
export function firstAccountId(accounts: AccountDto[] | undefined): string {
  return accounts?.[0]?.id ?? '';
}
