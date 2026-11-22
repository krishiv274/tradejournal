import { z } from 'zod';

// Mirrors KPI_KEYS in packages/core/src/dashboard/kpis.ts (an API test keeps them equal).
export const KPI_KEYS = [
  'netPnl',
  'winRate',
  'profitFactor',
  'expectancy',
  'avgWinLoss',
  'dayWinRate',
  'edgeScore',
  'totalTrades',
  'grossPnl',
  'fees',
  'avgWin',
  'avgLoss',
  'largestWin',
  'largestLoss',
  'maxDrawdown',
  'maxDrawdownPercent',
  'recoveryFactor',
  'totalR',
  'avgR',
  'avgHold',
  'maxConsecutiveWins',
  'maxConsecutiveLosses',
  'tradingDays',
  'volume',
  'avgMae',
  'avgMfe',
] as const;
export const kpiKeySchema = z.enum(KPI_KEYS);
export type KpiKey = z.infer<typeof kpiKeySchema>;
export const MAX_KPIS = 5;

export const DISPLAY_UNITS = ['currency', 'percent', 'r', 'points', 'ticks', 'pips'] as const;
export const displayUnitSchema = z.enum(DISPLAY_UNITS);
export type DisplayUnit = z.infer<typeof displayUnitSchema>;

export const TRADE_RESULTS = ['win', 'loss', 'breakeven'] as const;
export const tradeResultSchema = z.enum(TRADE_RESULTS);
export type TradeResult = z.infer<typeof tradeResultSchema>;

// ─────────────────────────────────────────────── Filters (query string)

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD');

/** `a,b,c` → ["a","b","c"]; empty → undefined. */
const csv = <T extends string>(item: z.ZodType<T, string>) =>
  z
    .string()
    .optional()
    .transform((s) =>
      s
        ? s
            .split(',')
            .map((x) => x.trim())
            .filter(Boolean)
        : undefined,
    )
    .pipe(z.array(item).max(200).optional());

export const dashboardQuerySchema = z
  .object({
    from: isoDate.optional(),
    to: isoDate.optional(),
    accountIds: csv(z.string().max(64)),
    symbols: csv(z.string().max(64)),
    side: z.enum(['LONG', 'SHORT']).optional(),
    strategyIds: csv(z.string().max(64)),
    tagIds: csv(z.string().max(64)),
    results: csv(tradeResultSchema),
    unit: displayUnitSchema.default('currency'),
    currency: z.string().length(3).toUpperCase().optional(),
  })
  .refine((q) => !q.from || !q.to || q.from <= q.to, {
    message: '"from" must not be after "to"',
    path: ['from'],
  });
export type DashboardQuery = z.input<typeof dashboardQuerySchema>;

/** Filter state as the web app holds it; serialised with `dashboardSearchParams`. */
export interface DashboardFilterState {
  from?: string | undefined;
  to?: string | undefined;
  accountIds?: string[] | undefined;
  symbols?: string[] | undefined;
  side?: 'LONG' | 'SHORT' | undefined;
  strategyIds?: string[] | undefined;
  tagIds?: string[] | undefined;
  results?: TradeResult[] | undefined;
}

export function dashboardSearchParams(
  filters: DashboardFilterState,
  extra: { unit?: DisplayUnit; currency?: string | undefined } = {},
): URLSearchParams {
  const p = new URLSearchParams();
  for (const [key, value] of Object.entries({ ...filters, ...extra })) {
    if (value === undefined || value === '') continue;
    if (Array.isArray(value)) {
      if (value.length) p.set(key, value.join(','));
    } else {
      p.set(key, String(value));
    }
  }
  return p;
}

// ─────────────────────────────────────────────── Response

const dec = z.string();
const decOrNull = z.string().nullable();

const bucketSchema = <K extends z.ZodType>(key: K) =>
  z.object({
    key,
    trades: z.number().int(),
    wins: z.number().int(),
    losses: z.number().int(),
    netPnl: dec,
    winRate: decOrNull,
  });

const binSchema = z.object({ from: dec, to: dec, count: z.number().int() });

export const dashboardSchema = z.object({
  /** The currency every amount is in. */
  currency: z.string(),
  /** Currencies among the accounts in scope (amounts never mix currencies). */
  currencies: z.array(z.string()),
  timeZone: z.string(),
  unit: displayUnitSchema,
  tradeCount: z.number().int(),
  /** Filtered trades with no value in the chosen unit. */
  excludedFromUnit: z.number().int(),
  /** Trades in other currencies, not included here. */
  otherCurrencyTrades: z.number().int(),
  /** Σ initial balance of the accounts in scope. */
  initialBalance: dec,
  kpis: z.record(kpiKeySchema, decOrNull),
  winLoss: z.object({
    winners: z.number().int(),
    losers: z.number().int(),
    breakeven: z.number().int(),
    grossProfit: dec,
    grossLoss: dec,
    avgWin: decOrNull,
    avgLoss: decOrNull,
    largestWin: decOrNull,
    largestLoss: decOrNull,
  }),
  edge: z.object({
    score: dec,
    components: z.array(z.object({ key: z.string(), weight: z.number(), subscore: dec })),
  }),
  equity: z.array(z.object({ at: z.iso.datetime(), value: dec, equity: dec, drawdown: dec })),
  daily: z.array(
    z.object({
      date: z.string(),
      pnl: dec,
      cumulative: dec,
      trades: z.number().int(),
      wins: z.number().int(),
      losses: z.number().int(),
    }),
  ),
  calendar: z.array(
    z.object({
      date: z.string(),
      pnl: dec,
      trades: z.number().int(),
      wins: z.number().int(),
      losses: z.number().int(),
      winRate: decOrNull,
      r: decOrNull,
    }),
  ),
  distributions: z.object({
    width: decOrNull,
    pnl: z.array(binSchema),
    r: z.array(binSchema),
    dayOfWeek: z.array(bucketSchema(z.number().int())),
    hour: z.array(bucketSchema(z.number().int())),
    duration: z.array(bucketSchema(z.string())),
  }),
  recent: z.array(
    z.object({
      id: z.string(),
      accountId: z.string(),
      symbol: z.string(),
      side: z.enum(['LONG', 'SHORT']),
      openedAt: z.iso.datetime(),
      closedAt: z.iso.datetime(),
      netPnl: dec,
      value: decOrNull,
      rMultiple: decOrNull,
    }),
  ),
  progress: z.object({
    rules: z.array(z.object({ id: z.string(), name: z.string() })),
    /** Per day with at least one check: rules followed / rules checked. */
    days: z.array(
      z.object({ date: z.string(), followed: z.number().int(), total: z.number().int() }),
    ),
  }),
});
export type DashboardDto = z.infer<typeof dashboardSchema>;

export const dashboardOptionsSchema = z.object({
  accounts: z.array(
    z.object({ id: z.string(), name: z.string(), currency: z.string(), type: z.string() }),
  ),
  symbols: z.array(z.string()),
  strategies: z.array(z.object({ id: z.string(), name: z.string(), color: z.string().nullable() })),
  tags: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      category: z.string().nullable(),
      color: z.string().nullable(),
    }),
  ),
});
export type DashboardOptions = z.infer<typeof dashboardOptionsSchema>;

// ─────────────────────────────────────────────── Layout & templates

export const WIDGET_TYPES = [
  'calendar',
  'calendar-advanced',
  'equity-curve',
  'cumulative-pnl',
  'daily-pnl',
  'distribution',
  'drawdown',
  'win-loss',
  'edge-score',
  'progress',
  'trades',
] as const;
export const widgetTypeSchema = z.enum(WIDGET_TYPES);
export type WidgetType = z.infer<typeof widgetTypeSchema>;

/** Column spans on the 12-column grid, and row-height steps. */
export const WIDGET_WIDTHS = [4, 6, 8, 12] as const;
export const WIDGET_HEIGHTS = [1, 2] as const;

export const widgetSchema = z.object({
  id: z.string().min(1).max(40),
  type: widgetTypeSchema,
  w: z.union([z.literal(4), z.literal(6), z.literal(8), z.literal(12)]),
  h: z.union([z.literal(1), z.literal(2)]),
});
export type Widget = z.infer<typeof widgetSchema>;

export const layoutSchema = z
  .object({
    version: z.literal(1),
    kpis: z.array(kpiKeySchema).max(MAX_KPIS, `At most ${MAX_KPIS} KPI widgets`),
    widgets: z.array(widgetSchema).max(40),
  })
  .refine((l) => new Set(l.kpis).size === l.kpis.length, {
    message: 'Each KPI can appear once',
    path: ['kpis'],
  })
  .refine((l) => new Set(l.widgets.map((w) => w.id)).size === l.widgets.length, {
    message: 'Widget ids must be unique',
    path: ['widgets'],
  });
export type DashboardLayout = z.infer<typeof layoutSchema>;

export const DEFAULT_LAYOUT: DashboardLayout = {
  version: 1,
  kpis: ['netPnl', 'winRate', 'profitFactor', 'dayWinRate', 'avgWinLoss'],
  widgets: [
    { id: 'edge', type: 'edge-score', w: 4, h: 1 },
    { id: 'cumulative', type: 'cumulative-pnl', w: 8, h: 1 },
    { id: 'daily', type: 'daily-pnl', w: 6, h: 1 },
    { id: 'winloss', type: 'win-loss', w: 6, h: 1 },
    { id: 'calendar', type: 'calendar', w: 8, h: 2 },
    { id: 'progress', type: 'progress', w: 4, h: 2 },
    { id: 'equity', type: 'equity-curve', w: 6, h: 1 },
    { id: 'drawdown', type: 'drawdown', w: 6, h: 1 },
    { id: 'distribution', type: 'distribution', w: 6, h: 1 },
    { id: 'trades', type: 'trades', w: 6, h: 1 },
  ],
};

const templateName = z.string().trim().min(1, 'Required').max(60);

export const templateCreateSchema = z
  .object({
    name: templateName,
    layout: layoutSchema.optional(),
    isDefault: z.boolean().optional(),
  })
  .strict();
export type TemplateCreateInput = z.input<typeof templateCreateSchema>;

export const templateUpdateSchema = z
  .object({ name: templateName, layout: layoutSchema, isDefault: z.literal(true) })
  .partial()
  .strict()
  .refine((v) => Object.keys(v).length > 0, { message: 'Nothing to update' });
export type TemplateUpdateInput = z.infer<typeof templateUpdateSchema>;

export const templateSchema = z.object({
  id: z.string(),
  name: z.string(),
  layout: layoutSchema,
  isDefault: z.boolean(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});
export type DashboardTemplateDto = z.infer<typeof templateSchema>;
