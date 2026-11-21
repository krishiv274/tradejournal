import { z } from 'zod';

// Enum values mirror the Prisma enums in packages/db/prisma/schema.prisma.
export const ACCOUNT_TYPES = ['LIVE', 'DEMO', 'PROP'] as const;
export const ACCOUNT_STATUSES = ['ACTIVE', 'INACTIVE', 'CLOSED'] as const;
export const PNL_METHODS = ['FIFO', 'LIFO', 'WAVG'] as const;
export const THEMES = ['LIGHT', 'DARK', 'SYSTEM'] as const;

export const accountTypeSchema = z.enum(ACCOUNT_TYPES);
export const accountStatusSchema = z.enum(ACCOUNT_STATUSES);
export const pnlMethodSchema = z.enum(PNL_METHODS);
export const themeSchema = z.enum(THEMES);

export type AccountType = z.infer<typeof accountTypeSchema>;
export type AccountStatus = z.infer<typeof accountStatusSchema>;
export type PnlMethod = z.infer<typeof pnlMethodSchema>;
export type ThemePreference = z.infer<typeof themeSchema>;

/** Supported account/reporting currencies with their display minor units. */
export const CURRENCIES = {
  USD: { name: 'US Dollar', minorUnits: 2 },
  INR: { name: 'Indian Rupee', minorUnits: 2 },
  EUR: { name: 'Euro', minorUnits: 2 },
  GBP: { name: 'British Pound', minorUnits: 2 },
  JPY: { name: 'Japanese Yen', minorUnits: 0 },
  AUD: { name: 'Australian Dollar', minorUnits: 2 },
  CAD: { name: 'Canadian Dollar', minorUnits: 2 },
  CHF: { name: 'Swiss Franc', minorUnits: 2 },
  SGD: { name: 'Singapore Dollar', minorUnits: 2 },
  HKD: { name: 'Hong Kong Dollar', minorUnits: 2 },
  AED: { name: 'UAE Dirham', minorUnits: 2 },
} as const;
export type Currency = keyof typeof CURRENCIES;
export const CURRENCY_CODES = Object.keys(CURRENCIES) as [Currency, ...Currency[]];
export const currencySchema = z.enum(CURRENCY_CODES);

/** Suggested broker names for the account form; free text is also accepted. */
export const BROKER_SUGGESTIONS = [
  'Zerodha',
  'Upstox',
  'Angel One',
  'Dhan',
  'Fyers',
  'Groww',
  'ICICI Direct',
  'Interactive Brokers',
  'MetaTrader 4',
  'MetaTrader 5',
  'NinjaTrader',
  'Tradovate',
  'thinkorswim',
  'Webull',
  'cTrader',
] as const;

/** True for any IANA zone the runtime knows (e.g. "Asia/Kolkata", "UTC"). */
export function isValidTimezone(tz: string): boolean {
  if (!tz) return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

export const timezoneSchema = z
  .string()
  .trim()
  .refine(isValidTimezone, { message: 'Unknown time zone' });

/**
 * Money crosses the API as a decimal string, never a JS number (ADR-007).
 * Up to 18 integer digits and 10 decimals, matching numeric(28,10).
 */
export const decimalStringSchema = z
  .string()
  .trim()
  .regex(/^-?\d{1,18}(\.\d{1,10})?$/, { message: 'Must be a decimal number, e.g. 25000.50' });

// ─────────────────────────────────────────────── Auth form inputs

export const emailSchema = z.string().trim().toLowerCase().pipe(z.email());
export const passwordSchema = z
  .string()
  .min(8, 'Use at least 8 characters')
  .max(128, 'Use at most 128 characters');
export const displayNameSchema = z.string().trim().min(1, 'Required').max(80);

export const signUpInputSchema = z.object({
  name: displayNameSchema,
  email: emailSchema,
  password: passwordSchema,
});
export const signInInputSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, 'Required'),
});

// ─────────────────────────────────────────────── Current user & settings

export const meSchema = z.object({
  id: z.string(),
  name: z.string(),
  email: z.string(),
  emailVerified: z.boolean(),
  image: z.string().nullable(),
  timezone: z.string(),
  currency: z.string(),
  defaultPnlMethod: pnlMethodSchema,
  theme: themeSchema,
  createdAt: z.iso.datetime(),
});
export type Me = z.infer<typeof meSchema>;

export const userSettingsInputSchema = z
  .object({
    name: displayNameSchema,
    timezone: timezoneSchema,
    currency: currencySchema,
    defaultPnlMethod: pnlMethodSchema,
    theme: themeSchema,
  })
  .partial()
  .strict()
  .refine((v) => Object.keys(v).length > 0, { message: 'Nothing to update' });
export type UserSettingsInput = z.infer<typeof userSettingsInputSchema>;

// ─────────────────────────────────────────────── Trading accounts

const accountFields = {
  name: z.string().trim().min(1, 'Required').max(80),
  broker: z.string().trim().max(80).nullable(),
  currency: currencySchema,
  timezone: timezoneSchema,
  type: accountTypeSchema,
  pnlMethod: pnlMethodSchema,
  initialBalance: decimalStringSchema,
  exchangeCalendar: z.string().trim().max(16).nullable(),
};

export const accountCreateSchema = z
  .object({
    name: accountFields.name,
    broker: accountFields.broker.optional(),
    type: accountFields.type.default('LIVE'),
    initialBalance: accountFields.initialBalance.default('0'),
    exchangeCalendar: accountFields.exchangeCalendar.optional(),
    // Omitted → the user's defaults (resolved server-side).
    currency: accountFields.currency.optional(),
    timezone: accountFields.timezone.optional(),
    pnlMethod: accountFields.pnlMethod.optional(),
  })
  .strict();
export type AccountCreateInput = z.input<typeof accountCreateSchema>;

export const accountUpdateSchema = z
  .object({ ...accountFields, status: accountStatusSchema })
  .partial()
  .strict()
  .refine((v) => Object.keys(v).length > 0, { message: 'Nothing to update' });
export type AccountUpdateInput = z.infer<typeof accountUpdateSchema>;

export const accountSchema = z.object({
  id: z.string(),
  name: z.string(),
  broker: z.string().nullable(),
  currency: z.string(),
  timezone: z.string(),
  type: accountTypeSchema,
  pnlMethod: pnlMethodSchema,
  status: accountStatusSchema,
  initialBalance: z.string(),
  exchangeCalendar: z.string().nullable(),
  archivedAt: z.iso.datetime().nullable(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
  tradeCount: z.number().int().nonnegative(),
});
export type AccountDto = z.infer<typeof accountSchema>;

// ─────────────────────────────────────────────── Trade summary (dashboard data seam)

export const tradeSummarySchema = z.object({
  accountCount: z.number().int().nonnegative(),
  tradeCount: z.number().int().nonnegative(),
  /** Net P&L only sums within one currency. */
  byCurrency: z.array(
    z.object({
      currency: z.string(),
      tradeCount: z.number().int().nonnegative(),
      netPnl: z.string(),
      /** Before charges: what most broker P&L reports show. */
      grossPnl: z.string(),
      /** Charges (fees, taxes) included in the difference. */
      fees: z.string(),
    }),
  ),
});
export type TradeSummary = z.infer<typeof tradeSummarySchema>;

/** Standard error body returned by the API. */
export const apiErrorSchema = z.object({
  error: z.string(),
  issues: z.array(z.object({ path: z.string(), message: z.string() })).optional(),
});
export type ApiError = z.infer<typeof apiErrorSchema>;
