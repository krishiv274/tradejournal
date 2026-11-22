import { KPI_CATALOG, type KpiKind } from '@tradejournal/core/dashboard';
import { money } from '@tradejournal/core/money';
import type { DisplayUnit, KpiKey } from '@tradejournal/shared';
import { formatMoney } from '@/lib/format';

/** What privacy mode shows instead of an amount. */
export const MASK = '•••••';

export const UNIT_LABELS: Record<DisplayUnit, string> = {
  currency: '$',
  percent: '%',
  r: 'R',
  points: 'Points',
  ticks: 'Ticks',
  pips: 'Pips',
};

const SUFFIX: Record<Exclude<DisplayUnit, 'currency'>, string> = {
  percent: '%',
  r: 'R',
  points: ' pts',
  ticks: ' ticks',
  pips: ' pips',
};

/**
 * Formats a decimal string with fixed decimals. Intl formats numeric strings exactly,
 * so no float conversion happens (ADR-007).
 */
export function formatDecimal(
  value: string,
  { decimals = 2, signed = false }: { decimals?: number; signed?: boolean } = {},
): string {
  return new Intl.NumberFormat('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
    signDisplay: signed ? 'exceptZero' : 'auto',
  }).format(value as unknown as number);
}

export interface FormatContext {
  unit: DisplayUnit;
  currency: string;
  /** Privacy mode: hide amounts in money. */
  privacy: boolean;
}

/** True when a value shown in `unit` reveals money (privacy mode hides it). */
export const isMoneyUnit = (unit: DisplayUnit) => unit === 'currency';

/** A result in the display unit: "+₹1,234.50", "+1.25R", "−12 ticks". */
export function formatAmount(
  value: string | null,
  ctx: FormatContext,
  opts: { signed?: boolean } = {},
): string {
  if (value === null) return '—';
  if (ctx.unit === 'currency') {
    return ctx.privacy ? MASK : formatMoney(value, ctx.currency, opts);
  }
  return `${formatDecimal(value, { signed: opts.signed ?? false })}${SUFFIX[ctx.unit]}`;
}

/** Compact axis label: "₹12.5K", "1.2R". Masked entirely in privacy mode for money. */
export function formatAxis(value: number, ctx: FormatContext): string {
  if (ctx.unit === 'currency' && ctx.privacy) return '';
  const compact = new Intl.NumberFormat('en-US', {
    notation: 'compact',
    maximumFractionDigits: 1,
  }).format(value);
  if (ctx.unit === 'currency') {
    const symbol =
      new Intl.NumberFormat('en-US', { style: 'currency', currency: ctx.currency })
        .formatToParts(0)
        .find((p) => p.type === 'currency')?.value ?? '';
    return value < 0 ? `-${symbol}${compact.slice(1)}` : `${symbol}${compact}`;
  }
  return `${compact}${ctx.unit === 'percent' ? '%' : ctx.unit === 'r' ? 'R' : ''}`;
}

export function formatDuration(ms: string | null): string {
  if (ms === null) return '—';
  const total = Math.round(Number(ms) / 1000);
  const d = Math.floor(total / 86_400);
  const h = Math.floor((total % 86_400) / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (d) return `${d}d ${h}h`;
  if (h) return `${h}h ${m}m`;
  if (m) return `${m}m ${s}s`;
  return `${s}s`;
}

/** 0–1 fraction → "57.1%". */
export const formatFraction = (v: string | null) =>
  v === null ? '—' : `${money(v).times(100).toFixed(1)}%`;

export function formatKpi(key: KpiKey, value: string | null, ctx: FormatContext): string {
  const kind: KpiKind = KPI_CATALOG[key].kind;
  switch (kind) {
    case 'amount':
      return formatAmount(value, ctx, { signed: key === 'netPnl' || key === 'expectancy' });
    case 'money':
      if (value === null) return '—';
      return ctx.privacy ? MASK : formatMoney(value, ctx.currency, { signed: key === 'grossPnl' });
    case 'fraction':
      return formatFraction(value);
    case 'ratio':
      return value === null ? '—' : formatDecimal(value, { decimals: 2 });
    case 'score':
      return value === null ? '—' : formatDecimal(value, { decimals: 1 });
    case 'count':
      return value === null ? '—' : formatDecimal(value, { decimals: 0 });
    case 'duration':
      return formatDuration(value);
  }
}

/** profit / loss / neutral colouring for a KPI value. */
export function kpiTone(key: KpiKey, value: string | null): 'profit' | 'loss' | undefined {
  if (value === null) return undefined;
  const d = money(value);
  const kind = KPI_CATALOG[key].kind;
  if (kind === 'amount' || kind === 'money') {
    if (key === 'fees' || key === 'avgLoss' || key === 'maxDrawdown') return undefined;
    return d.gt(0) ? 'profit' : d.lt(0) ? 'loss' : undefined;
  }
  if (key === 'profitFactor' || key === 'recoveryFactor') {
    return d.gte(1) ? 'profit' : 'loss';
  }
  return undefined;
}

/** Decimal string → number, for chart geometry only (ADR-026). Never used for math. */
export const toChartNumber = (v: string | null | undefined): number => (v ? Number(v) : 0);

// ─────────────────────────────────────────── Date presets

export const DATE_PRESETS = [
  { key: 'all', label: 'All time' },
  { key: '7d', label: 'Last 7 days' },
  { key: '30d', label: 'Last 30 days' },
  { key: '90d', label: 'Last 90 days' },
  { key: 'mtd', label: 'This month' },
  { key: 'lastMonth', label: 'Last month' },
  { key: 'ytd', label: 'This year' },
] as const;
export type DatePreset = (typeof DATE_PRESETS)[number]['key'];

const iso = (d: Date) => d.toISOString().slice(0, 10);

/** Inclusive YYYY-MM-DD range for a preset, relative to `today` (YYYY-MM-DD). */
export function presetRange(preset: DatePreset, today: string): { from?: string; to?: string } {
  const [y, m, d] = today.split('-').map(Number) as [number, number, number];
  const at = (yy: number, mm: number, dd: number) => iso(new Date(Date.UTC(yy, mm - 1, dd)));
  switch (preset) {
    case 'all':
      return {};
    case '7d':
      return { from: at(y, m, d - 6), to: today };
    case '30d':
      return { from: at(y, m, d - 29), to: today };
    case '90d':
      return { from: at(y, m, d - 89), to: today };
    case 'mtd':
      return { from: at(y, m, 1), to: today };
    case 'lastMonth':
      return { from: at(y, m - 1, 1), to: at(y, m, 0) };
    case 'ytd':
      return { from: at(y, 1, 1), to: today };
  }
}

/** Short form for tight spaces (calendar cells): "+₹12.2K", "+1.25R". */
export function formatCompactAmount(value: string, ctx: FormatContext): string {
  if (ctx.unit !== 'currency') return formatAmount(value, ctx, { signed: true });
  if (ctx.privacy) return MASK;
  const n = toChartNumber(value);
  const label = formatAxis(Math.abs(n), ctx);
  return n > 0 ? `+${label}` : n < 0 ? `-${label}` : label;
}
