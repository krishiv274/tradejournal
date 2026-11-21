'use client';

import {
  brokerInfoSchema,
  connectionSchema,
  executionSchema,
  importJobDetailSchema,
  importJobSchema,
  importPreviewSchema,
  importerInfoSchema,
  type ColumnMappingInput,
  type ExecutionInput,
  type ImportOptionsInput,
  type ManualTradeInput,
} from '@tradejournal/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { api, ApiRequestError } from '@/lib/api';
import { keys } from '@/lib/queries';

export const importKeys = {
  importers: ['importers'] as const,
  jobs: ['imports'] as const,
  job: (id: string) => ['imports', id] as const,
  executions: (accountId: string) => ['executions', accountId] as const,
  brokers: ['brokers'] as const,
  connections: (accountId: string) => ['connections', accountId] as const,
};

/** Multipart POST (the JSON helper can't send files). */
async function postForm<S extends z.ZodType>(
  path: string,
  form: FormData,
  schema: S,
): Promise<z.infer<S>> {
  const res = await fetch(path, { method: 'POST', body: form, credentials: 'same-origin' });
  const json: unknown = await res.json().catch(() => null);
  if (!res.ok) {
    const body = json as { error?: string; issues?: { path: string; message: string }[] } | null;
    throw new ApiRequestError(res.status, body?.error ?? 'Upload failed', body?.issues ?? []);
  }
  return schema.parse(json);
}

export interface UploadRequest {
  file: File;
  accountId: string;
  importer: string;
  mapping?: ColumnMappingInput | undefined;
  options?: ImportOptionsInput | undefined;
}

function toForm(r: UploadRequest): FormData {
  const form = new FormData();
  form.set('accountId', r.accountId);
  form.set('importer', r.importer);
  if (r.mapping) form.set('mapping', JSON.stringify(r.mapping));
  if (r.options && Object.keys(r.options).length) form.set('options', JSON.stringify(r.options));
  form.set('file', r.file); // last: the server reads fields before the file
  return form;
}

export function useImporters() {
  return useQuery({
    queryKey: importKeys.importers,
    queryFn: () => api('/api/imports/importers', { schema: z.array(importerInfoSchema) }),
    staleTime: Infinity,
  });
}

export function usePreview() {
  return useMutation({
    mutationFn: (r: UploadRequest) =>
      postForm('/api/imports/preview', toForm(r), importPreviewSchema),
  });
}

function useInvalidateTrading() {
  const qc = useQueryClient();
  return () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: importKeys.jobs }),
      qc.invalidateQueries({ queryKey: ['executions'] }),
      qc.invalidateQueries({ queryKey: keys.accountsAll }),
      qc.invalidateQueries({ queryKey: keys.summary }),
    ]);
}

export function useStartImport() {
  const invalidate = useInvalidateTrading();
  return useMutation({
    mutationFn: (r: UploadRequest) => postForm('/api/imports', toForm(r), importJobSchema),
    onSuccess: invalidate,
  });
}

/** Import history; polls while any job is still queued or running. */
export function useImportJobs() {
  return useQuery({
    queryKey: importKeys.jobs,
    queryFn: () => api('/api/imports', { schema: z.array(importJobSchema) }),
    refetchInterval: (q) =>
      q.state.data?.some((j) => j.status === 'PENDING' || j.status === 'RUNNING') ? 1500 : false,
  });
}

export function useImportJob(id: string | null) {
  return useQuery({
    queryKey: importKeys.job(id ?? ''),
    queryFn: () => api(`/api/imports/${id}`, { schema: importJobDetailSchema }),
    enabled: Boolean(id),
    refetchInterval: (q) =>
      q.state.data && (q.state.data.status === 'PENDING' || q.state.data.status === 'RUNNING')
        ? 1500
        : false,
  });
}

export function useUndoImport() {
  const invalidate = useInvalidateTrading();
  return useMutation({
    mutationFn: (id: string) => api(`/api/imports/${id}`, { method: 'DELETE' }),
    onSuccess: invalidate,
  });
}

export function useExecutions(accountId: string | null) {
  return useQuery({
    queryKey: importKeys.executions(accountId ?? ''),
    queryFn: () =>
      api(`/api/accounts/${accountId}/executions?limit=200`, { schema: z.array(executionSchema) }),
    enabled: Boolean(accountId),
    placeholderData: (prev) => prev,
  });
}

export function useAddExecution(accountId: string) {
  const invalidate = useInvalidateTrading();
  return useMutation({
    mutationFn: (input: ExecutionInput) =>
      api(`/api/accounts/${accountId}/executions`, {
        method: 'POST',
        body: input,
        schema: executionSchema,
      }),
    onSuccess: invalidate,
  });
}

export function useUpdateExecution() {
  const invalidate = useInvalidateTrading();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: Partial<ExecutionInput> }) =>
      api(`/api/executions/${id}`, { method: 'PATCH', body: input, schema: executionSchema }),
    onSuccess: invalidate,
  });
}

export function useDeleteExecution() {
  const invalidate = useInvalidateTrading();
  return useMutation({
    mutationFn: (id: string) => api(`/api/executions/${id}`, { method: 'DELETE' }),
    onSuccess: invalidate,
  });
}

export function useManualTrade(accountId: string) {
  const invalidate = useInvalidateTrading();
  return useMutation({
    mutationFn: (input: ManualTradeInput) =>
      api(`/api/accounts/${accountId}/trades/manual`, { method: 'POST', body: input }),
    onSuccess: invalidate,
  });
}

export function useBrokers() {
  return useQuery({
    queryKey: importKeys.brokers,
    queryFn: () => api('/api/brokers', { schema: z.array(brokerInfoSchema) }),
    staleTime: Infinity,
  });
}

export function useConnections(accountId: string) {
  return useQuery({
    queryKey: importKeys.connections(accountId),
    queryFn: () =>
      api(`/api/accounts/${accountId}/connections`, { schema: z.array(connectionSchema) }),
  });
}

export function useConnectionActions(accountId: string) {
  const qc = useQueryClient();
  const invalidate = useInvalidateTrading();
  const refresh = () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: importKeys.connections(accountId) }),
      invalidate(),
    ]);
  return {
    authorize: useMutation({
      mutationFn: (broker: string) =>
        api(`/api/accounts/${accountId}/connections/${broker}/authorize`, {
          method: 'POST',
          schema: z.object({ url: z.string() }),
        }),
    }),
    sync: useMutation({
      mutationFn: (id: string) =>
        api(`/api/connections/${id}/sync`, { method: 'POST', schema: connectionSchema }),
      onSettled: refresh,
    }),
    toggle: useMutation({
      mutationFn: ({ id, syncEnabled }: { id: string; syncEnabled: boolean }) =>
        api(`/api/connections/${id}`, {
          method: 'PATCH',
          body: { syncEnabled },
          schema: connectionSchema,
        }),
      onSettled: refresh,
    }),
    disconnect: useMutation({
      mutationFn: (id: string) => api(`/api/connections/${id}`, { method: 'DELETE' }),
      onSettled: refresh,
    }),
  };
}
