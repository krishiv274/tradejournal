'use client';

import {
  accountSchema,
  meSchema,
  tradeSummarySchema,
  type AccountCreateInput,
  type AccountDto,
  type AccountUpdateInput,
  type Me,
  type UserSettingsInput,
} from '@tradejournal/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { api } from '@/lib/api';

export const keys = {
  me: ['me'] as const,
  accounts: (includeArchived: boolean) => ['accounts', { includeArchived }] as const,
  accountsAll: ['accounts'] as const,
  summary: ['trades', 'summary'] as const,
};

const accountList = z.array(accountSchema);

export function useMe(initialData?: Me) {
  return useQuery({
    queryKey: keys.me,
    queryFn: () => api('/api/me', { schema: meSchema }),
    ...(initialData ? { initialData } : {}),
  });
}

/** Optimistic: the UI reflects the change immediately and rolls back on error. */
export function useUpdateMe() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: UserSettingsInput) =>
      api('/api/me', { method: 'PATCH', body: input, schema: meSchema }),
    onMutate: async (input) => {
      await qc.cancelQueries({ queryKey: keys.me });
      const previous = qc.getQueryData<Me>(keys.me);
      if (previous) qc.setQueryData<Me>(keys.me, { ...previous, ...input });
      return { previous };
    },
    onError: (_e, _input, ctx) => {
      if (ctx?.previous) qc.setQueryData(keys.me, ctx.previous);
    },
    onSuccess: (me) => qc.setQueryData(keys.me, me),
  });
}

export function useAccounts(includeArchived: boolean) {
  return useQuery({
    queryKey: keys.accounts(includeArchived),
    queryFn: () =>
      api(`/api/accounts${includeArchived ? '?includeArchived=true' : ''}`, {
        schema: accountList,
      }),
    placeholderData: (prev) => prev,
  });
}

export function useTradeSummary() {
  return useQuery({
    queryKey: keys.summary,
    queryFn: () => api('/api/trades/summary', { schema: tradeSummarySchema }),
  });
}

function useInvalidateAccounts() {
  const qc = useQueryClient();
  return () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: keys.accountsAll }),
      qc.invalidateQueries({ queryKey: keys.summary }),
    ]);
}

export function useCreateAccount() {
  const invalidate = useInvalidateAccounts();
  return useMutation({
    mutationFn: (input: AccountCreateInput) =>
      api('/api/accounts', { method: 'POST', body: input, schema: accountSchema }),
    onSuccess: invalidate,
  });
}

export function useUpdateAccount() {
  const invalidate = useInvalidateAccounts();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: AccountUpdateInput }) =>
      api(`/api/accounts/${id}`, { method: 'PATCH', body: input, schema: accountSchema }),
    onSuccess: invalidate,
  });
}

/**
 * Archive / unarchive optimistically: the card updates (or leaves the active
 * list) at once; the server result reconciles afterwards.
 */
export function useSetArchived() {
  const qc = useQueryClient();
  const invalidate = useInvalidateAccounts();
  return useMutation({
    mutationFn: ({ id, archived }: { id: string; archived: boolean }) =>
      api(`/api/accounts/${id}/${archived ? 'archive' : 'unarchive'}`, {
        method: 'POST',
        schema: accountSchema,
      }),
    onMutate: async ({ id, archived }) => {
      await qc.cancelQueries({ queryKey: keys.accountsAll });
      const snapshot = qc.getQueriesData<AccountDto[]>({ queryKey: keys.accountsAll });
      const archivedAt = archived ? new Date().toISOString() : null;
      qc.setQueryData<AccountDto[]>(keys.accounts(true), (list) =>
        list?.map((a) => (a.id === id ? { ...a, archivedAt } : a)),
      );
      qc.setQueryData<AccountDto[]>(keys.accounts(false), (list) =>
        archived ? list?.filter((a) => a.id !== id) : list,
      );
      return { snapshot };
    },
    onError: (_e, _v, ctx) => ctx?.snapshot.forEach(([key, data]) => qc.setQueryData(key, data)),
    onSettled: invalidate,
  });
}

export function useDeleteAccount() {
  const qc = useQueryClient();
  const invalidate = useInvalidateAccounts();
  return useMutation({
    mutationFn: (id: string) => api(`/api/accounts/${id}`, { method: 'DELETE' }),
    onMutate: async (id) => {
      await qc.cancelQueries({ queryKey: keys.accountsAll });
      const snapshot = qc.getQueriesData<AccountDto[]>({ queryKey: keys.accountsAll });
      qc.setQueriesData<AccountDto[]>({ queryKey: keys.accountsAll }, (list) =>
        list?.filter((a) => a.id !== id),
      );
      return { snapshot };
    },
    onError: (_e, _v, ctx) => ctx?.snapshot.forEach(([key, data]) => qc.setQueryData(key, data)),
    onSettled: invalidate,
  });
}
