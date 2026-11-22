'use client';

import {
  dashboardOptionsSchema,
  dashboardSchema,
  dashboardSearchParams,
  templateSchema,
  type DashboardFilterState,
  type DashboardTemplateDto,
  type DisplayUnit,
  type TemplateCreateInput,
  type TemplateUpdateInput,
} from '@tradejournal/shared';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { api } from '@/lib/api';

export const dashboardKeys = {
  all: ['dashboard'] as const,
  data: (params: string) => ['dashboard', 'data', params] as const,
  options: ['dashboard', 'options'] as const,
  templates: ['dashboard', 'templates'] as const,
};

export function useDashboard(
  filters: DashboardFilterState,
  unit: DisplayUnit,
  currency: string | undefined,
) {
  const params = dashboardSearchParams(filters, { unit, currency }).toString();
  return useQuery({
    queryKey: dashboardKeys.data(params),
    queryFn: () => api(`/api/dashboard${params ? `?${params}` : ''}`, { schema: dashboardSchema }),
    // Keep the previous numbers on screen while a new filter loads (no flashing skeletons).
    placeholderData: keepPreviousData,
  });
}

export function useDashboardOptions() {
  return useQuery({
    queryKey: dashboardKeys.options,
    queryFn: () => api('/api/dashboard/options', { schema: dashboardOptionsSchema }),
    staleTime: 60_000,
  });
}

const templateList = z.array(templateSchema);

export function useTemplates() {
  return useQuery({
    queryKey: dashboardKeys.templates,
    queryFn: () => api('/api/dashboard/templates', { schema: templateList }),
  });
}

export function useCreateTemplate() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: TemplateCreateInput) =>
      api('/api/dashboard/templates', { method: 'POST', body: input, schema: templateSchema }),
    onSuccess: () => qc.invalidateQueries({ queryKey: dashboardKeys.templates }),
  });
}

/** Optimistic: layout and name changes show at once and roll back on error. */
export function useUpdateTemplate() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: TemplateUpdateInput }) =>
      api(`/api/dashboard/templates/${id}`, {
        method: 'PATCH',
        body: input,
        schema: templateSchema,
      }),
    onMutate: async ({ id, input }) => {
      await qc.cancelQueries({ queryKey: dashboardKeys.templates });
      const previous = qc.getQueryData<DashboardTemplateDto[]>(dashboardKeys.templates);
      qc.setQueryData<DashboardTemplateDto[]>(dashboardKeys.templates, (list) =>
        list?.map((t) => {
          if (t.id === id) return { ...t, ...input, isDefault: input.isDefault ?? t.isDefault };
          return input.isDefault ? { ...t, isDefault: false } : t;
        }),
      );
      return { previous };
    },
    onError: (_e, _v, ctx) => {
      if (ctx?.previous) qc.setQueryData(dashboardKeys.templates, ctx.previous);
    },
    onSettled: () => qc.invalidateQueries({ queryKey: dashboardKeys.templates }),
  });
}

export function useDeleteTemplate() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api(`/api/dashboard/templates/${id}`, { method: 'DELETE' }),
    onSettled: () => qc.invalidateQueries({ queryKey: dashboardKeys.templates }),
  });
}
