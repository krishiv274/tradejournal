import { z } from 'zod';
import { decimalStringSchema } from './domain.js';

export const ASSET_CLASSES = [
  'EQUITY',
  'FUTURE',
  'OPTION',
  'FOREX',
  'CRYPTO',
  'CFD',
  'INDEX',
  'OTHER',
] as const;
export const assetClassSchema = z.enum(ASSET_CLASSES);
export type AssetClass = z.infer<typeof assetClassSchema>;

export const IMPORT_STATUSES = ['PENDING', 'RUNNING', 'SUCCEEDED', 'FAILED'] as const;
export const importStatusSchema = z.enum(IMPORT_STATUSES);

const positiveDecimal = decimalStringSchema.refine(
  (v) => !v.startsWith('-') && !/^0+(\.0+)?$/.test(v),
  {
    message: 'Must be greater than 0',
  },
);
const nonNegativeDecimal = decimalStringSchema.refine((v) => !v.startsWith('-'), {
  message: 'Must not be negative',
});
const symbolSchema = z
  .string()
  .trim()
  .min(1, 'Required')
  .max(64)
  .transform((s) => s.toUpperCase());

// ─────────────────────────────────────────────── File import

const columnMappingObject = z
  .object({
    date: z.string().min(1),
    time: z.string().optional(),
    symbol: z.string().min(1),
    side: z.string().optional(),
    quantity: z.string().min(1),
    /** Per-unit price, or … */
    price: z.string().min(1).optional(),
    /** … the order total (price = value ÷ quantity), e.g. Groww's "Value". */
    value: z.string().min(1).optional(),
    /** Rows whose status isn't executed/filled/complete are skipped. */
    status: z.string().optional(),
    fees: z.string().optional(),
    id: z.string().optional(),
    multiplier: z.string().optional(),
    assetClass: z.string().optional(),
  })
  .strict();

export const columnMappingSchema = columnMappingObject.refine((m) => Boolean(m.price || m.value), {
  message: 'Map a price column or an order value column',
  path: ['price'],
});
export type ColumnMappingInput = z.infer<typeof columnMappingSchema>;
/** For suggestions, where any field may be missing. */
export const partialColumnMappingSchema = columnMappingObject.partial();

export const importOptionsSchema = z
  .object({
    /** AUTO (default): same-day round trips intraday, held positions delivery. */
    equityProduct: z.enum(['AUTO', 'INTRADAY', 'DELIVERY']).optional(),
    order: z.enum(['DMY', 'MDY']).optional(),
    /** Override the account time zone for this file (e.g. MT server time). */
    timeZone: z.string().optional(),
    multipliers: z.record(z.string(), positiveDecimal).optional(),
  })
  .strict();
export type ImportOptionsInput = z.infer<typeof importOptionsSchema>;

export const importerInfoSchema = z.object({ id: z.string(), label: z.string(), hint: z.string() });
export type ImporterInfo = z.infer<typeof importerInfoSchema>;

const executionPreviewSchema = z.object({
  externalId: z.string(),
  symbol: z.string(),
  side: z.enum(['BUY', 'SELL']),
  quantity: z.string(),
  price: z.string(),
  fees: z.string(),
  executedAt: z.iso.datetime(),
  assetClass: assetClassSchema,
  multiplier: z.string(),
});

export const rowErrorSchema = z.object({
  line: z.number().int(),
  message: z.string(),
  raw: z.record(z.string(), z.string()),
});
export type RowErrorDto = z.infer<typeof rowErrorSchema>;

export const importPreviewSchema = z.object({
  /** Detected importer id, or null when the user must map columns. */
  detected: z.string().nullable(),
  importer: z.string(),
  header: z.array(z.string()),
  sample: z.array(z.array(z.string())),
  suggestedMapping: partialColumnMappingSchema,
  rowCount: z.number().int(),
  parsedCount: z.number().int(),
  skipped: z.number().int(),
  executions: z.array(executionPreviewSchema),
  errors: z.array(rowErrorSchema),
  errorCount: z.number().int(),
});
export type ImportPreview = z.infer<typeof importPreviewSchema>;

export const importJobSchema = z.object({
  id: z.string(),
  accountId: z.string(),
  accountName: z.string(),
  source: z.string(),
  fileName: z.string().nullable(),
  status: importStatusSchema,
  rowCount: z.number().int(),
  importedCount: z.number().int(),
  duplicateCount: z.number().int(),
  skippedCount: z.number().int(),
  errorCount: z.number().int(),
  error: z.string().nullable(),
  createdAt: z.iso.datetime(),
  finishedAt: z.iso.datetime().nullable(),
});
export type ImportJobDto = z.infer<typeof importJobSchema>;

export const importJobDetailSchema = importJobSchema.extend({ errors: z.array(rowErrorSchema) });
export type ImportJobDetail = z.infer<typeof importJobDetailSchema>;

// ─────────────────────────────────────────────── Executions & manual entry

const executionFields = {
  symbol: symbolSchema,
  side: z.enum(['BUY', 'SELL']),
  quantity: positiveDecimal,
  price: nonNegativeDecimal,
  fees: nonNegativeDecimal,
  executedAt: z.iso.datetime({ offset: true }),
  multiplier: positiveDecimal,
  assetClass: assetClassSchema,
};

export const executionInputSchema = z
  .object({
    ...executionFields,
    fees: executionFields.fees.default('0'),
    multiplier: executionFields.multiplier.default('1'),
    assetClass: executionFields.assetClass.default('EQUITY'),
  })
  .strict();
export type ExecutionInput = z.input<typeof executionInputSchema>;

// Built from the raw fields: a partial of the input schema would re-apply its
// defaults and silently reset fees/multiplier on every edit.
export const executionUpdateSchema = z
  .object(executionFields)
  .partial()
  .strict()
  .refine((v) => Object.keys(v).length > 0, { message: 'Nothing to update' });

export const executionSchema = z.object({
  id: z.string(),
  accountId: z.string(),
  symbol: z.string(),
  side: z.enum(['BUY', 'SELL']),
  quantity: z.string(),
  price: z.string(),
  fees: z.string(),
  executedAt: z.iso.datetime(),
  multiplier: z.string(),
  assetClass: assetClassSchema,
  source: z.enum(['IMPORT', 'MANUAL', 'SYNC']),
  externalId: z.string().nullable(),
});
export type ExecutionDto = z.infer<typeof executionSchema>;

/** A whole trade typed in by hand; becomes one entry and (optionally) one exit fill. */
export const manualTradeSchema = z
  .object({
    symbol: symbolSchema,
    side: z.enum(['LONG', 'SHORT']),
    quantity: positiveDecimal,
    entryPrice: nonNegativeDecimal,
    entryAt: z.iso.datetime({ offset: true }),
    exitPrice: nonNegativeDecimal.optional(),
    exitAt: z.iso.datetime({ offset: true }).optional(),
    fees: nonNegativeDecimal.default('0'),
    multiplier: positiveDecimal.default('1'),
    assetClass: assetClassSchema.default('EQUITY'),
  })
  .strict()
  .refine((v) => (v.exitPrice === undefined) === (v.exitAt === undefined), {
    message: 'Exit price and exit time go together',
    path: ['exitAt'],
  })
  .refine((v) => !v.exitAt || new Date(v.exitAt) >= new Date(v.entryAt), {
    message: 'Exit must be after entry',
    path: ['exitAt'],
  });
export type ManualTradeInput = z.input<typeof manualTradeSchema>;

// ─────────────────────────────────────────────── Broker connections

export const brokerInfoSchema = z.object({
  id: z.string(),
  label: z.string(),
  /** API credentials are configured on the server. */
  configured: z.boolean(),
  currencies: z.array(z.string()),
});
export type BrokerInfo = z.infer<typeof brokerInfoSchema>;

export const connectionSchema = z.object({
  id: z.string(),
  accountId: z.string(),
  broker: z.string(),
  status: z.enum(['ACTIVE', 'ERROR', 'DISCONNECTED']),
  externalAccountId: z.string().nullable(),
  syncEnabled: z.boolean(),
  lastSyncAt: z.iso.datetime().nullable(),
  lastError: z.string().nullable(),
  tokenExpiresAt: z.iso.datetime().nullable(),
});
export type ConnectionDto = z.infer<typeof connectionSchema>;
