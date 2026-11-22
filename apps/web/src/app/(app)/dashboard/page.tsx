'use client';

import { localDate } from '@tradejournal/core/time';
import {
  DEFAULT_LAYOUT,
  DISPLAY_UNITS,
  dashboardSearchParams,
  TRADE_RESULTS,
  WIDGET_TYPES,
  type DashboardFilterState,
  type DashboardLayout,
  type DisplayUnit,
  type TradeResult,
} from '@tradejournal/shared';
import {
  ArrowRight,
  Copy,
  Eye,
  EyeOff,
  LayoutTemplate,
  Pencil,
  Plus,
  Star,
  Trash2,
  Wallet,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useState, type FormEvent } from 'react';
import { FilterBar } from '@/components/dashboard/filter-bar';
import { KpiRow } from '@/components/dashboard/kpi-row';
import { Segmented } from '@/components/dashboard/widget-frame';
import { WIDGET_LABELS, WidgetGrid } from '@/components/dashboard/widget-grid';
import { Button, buttonVariants } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Field, Input, Select } from '@/components/ui/field';
import { Menu, MenuItem } from '@/components/ui/menu';
import { Card, Skeleton } from '@/components/ui/surface';
import { toast } from '@/components/ui/toast';
import { UNIT_LABELS, type FormatContext } from '@/lib/dashboard-format';
import {
  useCreateTemplate,
  useDashboard,
  useDashboardOptions,
  useDeleteTemplate,
  useTemplates,
  useUpdateTemplate,
} from '@/lib/dashboard-queries';
import { useMe } from '@/lib/queries';
import { useLocalFlag } from '@/lib/use-local-flag';
import { cn } from '@/lib/utils';

export default function DashboardPage() {
  return (
    <Suspense fallback={<Skeleton className="mx-auto h-96 max-w-7xl" />}>
      <Dashboard />
    </Suspense>
  );
}

function greeting(timezone: string): string {
  const hour = Number(
    new Intl.DateTimeFormat('en-US', { hour: 'numeric', hour12: false, timeZone: timezone }).format(
      new Date(),
    ),
  );
  return hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
}

const list = (v: string | null) => (v ? v.split(',').filter(Boolean) : undefined);

/** Filters live in the URL so a view can be reloaded, bookmarked and shared. */
function readParams(sp: URLSearchParams): {
  filters: DashboardFilterState;
  unit: DisplayUnit;
  currency: string | undefined;
} {
  const side = sp.get('side');
  const unit = sp.get('unit') as DisplayUnit | null;
  return {
    filters: {
      from: sp.get('from') ?? undefined,
      to: sp.get('to') ?? undefined,
      accountIds: list(sp.get('accountIds')),
      symbols: list(sp.get('symbols')),
      side: side === 'LONG' || side === 'SHORT' ? side : undefined,
      strategyIds: list(sp.get('strategyIds')),
      tagIds: list(sp.get('tagIds')),
      results: list(sp.get('results'))?.filter((r): r is TradeResult =>
        (TRADE_RESULTS as readonly string[]).includes(r),
      ),
    },
    unit: unit && DISPLAY_UNITS.includes(unit) ? unit : 'currency',
    currency: sp.get('currency') ?? undefined,
  };
}

function Dashboard() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { filters, unit, currency } = readParams(new URLSearchParams(searchParams.toString()));
  const navigate = (next: {
    filters?: DashboardFilterState;
    unit?: DisplayUnit;
    currency?: string | undefined;
  }) => {
    const u = next.unit ?? unit;
    const params = dashboardSearchParams(next.filters ?? filters, {
      ...(u !== 'currency' ? { unit: u } : {}),
      currency: 'currency' in next ? next.currency : currency,
    });
    const qs = params.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  };

  const { data: me } = useMe();
  const timeZone = me?.timezone ?? 'UTC';
  const today = localDate(new Date(), timeZone);
  const [privacy, setPrivacy] = useLocalFlag('tj-privacy');

  const { data: d, isPending, isFetching } = useDashboard(filters, unit, currency);
  const { data: options } = useDashboardOptions();
  const { data: templates } = useTemplates();
  const updateTemplate = useUpdateTemplate();
  const createTemplate = useCreateTemplate();
  const deleteTemplate = useDeleteTemplate();

  const [activeId, setActiveId] = useState<string>();
  const active =
    templates?.find((t) => t.id === activeId) ??
    templates?.find((t) => t.isDefault) ??
    templates?.[0];
  const [draft, setDraft] = useState<DashboardLayout | null>(null);
  const editing = draft !== null;
  const layout = draft ?? active?.layout ?? DEFAULT_LAYOUT;
  const [naming, setNaming] = useState<null | 'new' | 'rename' | 'duplicate'>(null);

  const ctx: FormatContext = { unit, currency: d?.currency ?? me?.currency ?? 'USD', privacy };
  const firstName = me?.name.split(' ')[0] ?? '';

  const save = () => {
    if (!active || !draft) return;
    updateTemplate.mutate(
      { id: active.id, input: { layout: draft } },
      {
        onSuccess: () => toast('Layout saved'),
        onError: (e) => toast(e.message, 'error'),
      },
    );
    setDraft(null);
  };

  const addWidget = (type: (typeof WIDGET_TYPES)[number]) => {
    const base = draft ?? layout;
    const wide = type.startsWith('calendar') || type === 'trades';
    const taken = new Set(base.widgets.map((w) => w.id));
    let n = 1;
    while (taken.has(`${type}-${n}`)) n += 1;
    setDraft({
      ...base,
      widgets: [...base.widgets, { id: `${type}-${n}`, type, w: wide ? 8 : 6, h: wide ? 2 : 1 }],
    });
  };

  const onNamed = (name: string) => {
    if (naming === 'rename' && active) {
      updateTemplate.mutate({ id: active.id, input: { name } });
    } else if (naming) {
      createTemplate.mutate(
        { name, layout: naming === 'duplicate' ? layout : DEFAULT_LAYOUT },
        {
          onSuccess: (t) => {
            setActiveId(t.id);
            setDraft(null);
            toast(`Template “${t.name}” created`);
          },
          onError: (e) => toast(e.message, 'error'),
        },
      );
    }
    setNaming(null);
  };

  return (
    <div className="mx-auto max-w-7xl space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight md:text-3xl">
            {me ? `${greeting(timeZone)}, ${firstName}` : 'Dashboard'}
          </h1>
          <p className="mt-1 text-sm text-muted">
            {d
              ? `${d.tradeCount} closed trades · ${d.currency}${isFetching ? ' · updating…' : ''}`
              : 'Loading your numbers…'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {templates && templates.length > 0 && (
            <Select
              aria-label="Dashboard template"
              data-testid="template-select"
              value={active?.id ?? ''}
              disabled={editing}
              onChange={(e) => setActiveId(e.target.value)}
              className="h-9 w-auto max-w-48"
            >
              {templates.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                  {t.isDefault ? ' (default)' : ''}
                </option>
              ))}
            </Select>
          )}
          <Menu
            trigger={(props) => (
              <Button variant="outline" size="icon" aria-label="Template actions" {...props}>
                <LayoutTemplate className="h-4 w-4" aria-hidden="true" />
              </Button>
            )}
          >
            {(close) => (
              <>
                <MenuItem onSelect={() => (close(), setNaming('new'))}>
                  <Plus className="h-4 w-4" /> New template
                </MenuItem>
                <MenuItem onSelect={() => (close(), setNaming('duplicate'))}>
                  <Copy className="h-4 w-4" /> Duplicate this layout
                </MenuItem>
                <MenuItem onSelect={() => (close(), setNaming('rename'))}>
                  <Pencil className="h-4 w-4" /> Rename
                </MenuItem>
                {active && !active.isDefault && (
                  <MenuItem
                    onSelect={() => {
                      close();
                      updateTemplate.mutate(
                        { id: active.id, input: { isDefault: true } },
                        { onSuccess: () => toast(`“${active.name}” is now the default`) },
                      );
                    }}
                  >
                    <Star className="h-4 w-4" /> Set as default
                  </MenuItem>
                )}
                {active && templates && templates.length > 1 && (
                  <MenuItem
                    tone="danger"
                    onSelect={() => {
                      close();
                      deleteTemplate.mutate(active.id, {
                        onSuccess: () => setActiveId(undefined),
                        onError: (e) => toast(e.message, 'error'),
                      });
                    }}
                  >
                    <Trash2 className="h-4 w-4" /> Delete template
                  </MenuItem>
                )}
              </>
            )}
          </Menu>
          <Button
            variant="outline"
            size="icon"
            aria-pressed={privacy}
            aria-label={privacy ? 'Show amounts' : 'Hide amounts (privacy mode)'}
            title={privacy ? 'Show amounts' : 'Privacy mode'}
            data-testid="privacy-toggle"
            onClick={() => setPrivacy(!privacy)}
            className={cn(privacy && 'border-accent/60 text-accent')}
          >
            {privacy ? (
              <EyeOff className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Eye className="h-4 w-4" aria-hidden="true" />
            )}
          </Button>
          {editing ? (
            <>
              <Button variant="ghost" onClick={() => setDraft(null)}>
                Cancel
              </Button>
              <Button onClick={save} data-testid="save-layout" loading={updateTemplate.isPending}>
                Save layout
              </Button>
            </>
          ) : (
            <Button
              variant="outline"
              onClick={() => setDraft(layout)}
              disabled={!active}
              data-testid="customize"
            >
              <Pencil className="h-4 w-4" aria-hidden="true" /> Customize
            </Button>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <FilterBar
          filters={filters}
          onChange={(f) => navigate({ filters: f })}
          options={options}
          today={today}
        />
        <div className="flex items-center gap-2">
          {d && d.currencies.length > 1 && (
            <Select
              aria-label="Currency"
              value={d.currency}
              onChange={(e) => navigate({ currency: e.target.value })}
              className="h-9 w-auto"
            >
              {d.currencies.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </Select>
          )}
          <Segmented
            label="Display unit"
            value={unit}
            onChange={(u) => navigate({ unit: u })}
            options={DISPLAY_UNITS.map((u) => ({
              value: u,
              label: u === 'currency' ? (d?.currency ?? UNIT_LABELS.currency) : UNIT_LABELS[u],
            }))}
          />
        </div>
      </div>

      {d && (d.otherCurrencyTrades > 0 || d.excludedFromUnit > 0) && (
        <div className="space-y-1 text-xs text-muted" data-testid="dashboard-notices">
          {d.otherCurrencyTrades > 0 && (
            <p>
              {d.otherCurrencyTrades} trades in{' '}
              {d.currencies.filter((c) => c !== d.currency).join(', ')} are not included: amounts
              are never mixed across currencies. Switch the currency to see them.
            </p>
          )}
          {d.excludedFromUnit > 0 && (
            <p>
              {d.excludedFromUnit} trades have no value in {UNIT_LABELS[unit]} and are left out of
              amounts in that unit.
            </p>
          )}
        </div>
      )}

      {options && options.accounts.length === 0 && (
        <Card className="animate-pop flex flex-col items-start gap-4 border-accent/40 bg-[radial-gradient(120%_120%_at_0%_0%,var(--glow),transparent_60%)] p-6 sm:flex-row sm:items-center">
          <span className="rounded-xl bg-accent-soft p-3 text-accent">
            <Wallet className="h-6 w-6" aria-hidden="true" />
          </span>
          <div className="flex-1">
            <p className="font-semibold">Add your first trading account</p>
            <p className="mt-1 text-sm text-muted">
              Each broker or prop account keeps its own currency, time zone and P&amp;L method.
            </p>
          </div>
          <Link href="/settings/accounts?new=1" className={buttonVariants()}>
            Create account <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </Card>
      )}

      <KpiRow
        kpis={layout.kpis}
        d={d}
        ctx={ctx}
        editing={editing}
        onChange={(kpis) => setDraft({ ...layout, kpis })}
      />

      {editing && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-dashed border-accent/50 bg-accent-soft/40 px-3 py-2 text-sm">
          <span className="text-muted">
            Drag the grips to rearrange, or use the arrows. Resize with the width and height
            buttons.
          </span>
          <Menu
            align="start"
            trigger={(props) => (
              <Button size="sm" variant="outline" {...props} data-testid="add-widget">
                <Plus className="h-4 w-4" aria-hidden="true" /> Add widget
              </Button>
            )}
          >
            {(close) =>
              WIDGET_TYPES.map((type) => (
                <MenuItem key={type} onSelect={() => (close(), addWidget(type))}>
                  {WIDGET_LABELS[type]}
                </MenuItem>
              ))
            }
          </Menu>
        </div>
      )}

      {d ? (
        <WidgetGrid
          widgets={layout.widgets}
          editing={editing}
          onWidgetsChange={(widgets) => setDraft({ ...layout, widgets })}
          context={{ d, ctx, options, today }}
        />
      ) : (
        isPending && (
          <div className="grid grid-cols-12 gap-4">
            {Array.from({ length: 4 }, (_, i) => (
              <Skeleton key={i} className="col-span-12 h-80 md:col-span-6" />
            ))}
          </div>
        )
      )}

      <NameDialog
        key={naming ?? 'closed'}
        mode={naming}
        initial={
          naming === 'rename'
            ? (active?.name ?? '')
            : naming === 'duplicate'
              ? `${active?.name ?? 'Layout'} copy`
              : ''
        }
        onClose={() => setNaming(null)}
        onSubmit={onNamed}
      />
    </div>
  );
}

function NameDialog({
  mode,
  initial,
  onClose,
  onSubmit,
}: {
  mode: null | 'new' | 'rename' | 'duplicate';
  initial: string;
  onClose: () => void;
  onSubmit: (name: string) => void;
}) {
  const [name, setName] = useState(initial);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (name.trim()) onSubmit(name.trim());
  };
  return (
    <Dialog
      open={mode !== null}
      onClose={onClose}
      title={mode === 'rename' ? 'Rename template' : 'New dashboard template'}
      description={
        mode === 'duplicate'
          ? 'Starts from the layout you are looking at.'
          : mode === 'new'
            ? 'Starts from the default layout.'
            : undefined
      }
    >
      <form onSubmit={submit} className="space-y-4">
        <Field label="Name">
          {(props) => (
            <Input
              {...props}
              value={name}
              maxLength={60}
              onChange={(e) => setName(e.target.value)}
              data-testid="template-name"
            />
          )}
        </Field>
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={!name.trim()} data-testid="template-name-save">
            Save
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
