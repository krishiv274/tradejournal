import { z } from 'zod';

/** Empty strings (common in .env files) count as unset. */
const optionalString = z
  .string()
  .optional()
  .transform((v) => (v ? v : undefined));

/** Server-side env for apps/api. Parsed once at boot; invalid config fails fast. */
export const apiEnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  API_PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  API_HOST: z.string().default('0.0.0.0'),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  CORS_ORIGIN: z.string().default('http://localhost:3000'),
  DATABASE_URL: z.string().min(1),
  REDIS_URL: z.string().min(1),
  SENTRY_DSN: optionalString,
  /** Public origin of the web app. Auth links and OAuth callbacks are built from it. */
  APP_URL: z.url().default('http://localhost:3000'),
  /** Signs session cookies and tokens. Required (32+ chars) in production. */
  BETTER_AUTH_SECRET: z.string().min(32, 'BETTER_AUTH_SECRET must be at least 32 characters'),
  GITHUB_CLIENT_ID: optionalString,
  GITHUB_CLIENT_SECRET: optionalString,
  GOOGLE_CLIENT_ID: optionalString,
  GOOGLE_CLIENT_SECRET: optionalString,
  /** e.g. smtp://localhost:1025 (Mailpit). Unset → emails are logged instead of sent. */
  SMTP_URL: optionalString,
  MAIL_FROM: z.string().default('TradeJournal <no-reply@tradejournal.local>'),
  /** 32 random bytes, base64. Encrypts broker tokens at rest. Required in production. */
  ENCRYPTION_KEY: z
    .string()
    .refine(
      (v) => Buffer.from(v, 'base64').length === 32,
      'ENCRYPTION_KEY must be 32 bytes, base64',
    ),
  /** Largest accepted import file, in bytes. */
  IMPORT_MAX_BYTES: z.coerce
    .number()
    .int()
    .positive()
    .default(10 * 1024 * 1024),
  /** Process jobs inline instead of via BullMQ (tests, or dev without Redis). */
  JOBS_INLINE: z
    .enum(['true', 'false'])
    .default('false')
    .transform((v) => v === 'true'),
  /** Minutes between scheduled broker syncs. */
  SYNC_INTERVAL_MINUTES: z.coerce.number().int().min(5).default(15),
  ZERODHA_API_KEY: optionalString,
  ZERODHA_API_SECRET: optionalString,
  UPSTOX_CLIENT_ID: optionalString,
  UPSTOX_CLIENT_SECRET: optionalString,
});

export type ApiEnv = z.infer<typeof apiEnvSchema>;

/**
 * Local defaults matching docker-compose.yml (plus a throwaway auth secret), so a
 * fresh clone runs without a .env file. Never applied in production, where missing
 * config must fail fast.
 */
export const DEV_SERVICE_DEFAULTS = {
  DATABASE_URL: 'postgresql://tradejournal:tradejournal@localhost:5432/tradejournal?schema=public',
  REDIS_URL: 'redis://localhost:6379',
  BETTER_AUTH_SECRET: 'dev-only-insecure-secret-do-not-use-in-production',
  // 32 zero bytes: obviously not a secret, fine for local data only.
  ENCRYPTION_KEY: 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=',
} as const;

export function parseApiEnv(source: Record<string, string | undefined>): ApiEnv {
  const isProduction = source.NODE_ENV === 'production';
  const input = isProduction
    ? source
    : {
        ...source,
        DATABASE_URL: source.DATABASE_URL || DEV_SERVICE_DEFAULTS.DATABASE_URL,
        REDIS_URL: source.REDIS_URL || DEV_SERVICE_DEFAULTS.REDIS_URL,
        BETTER_AUTH_SECRET: source.BETTER_AUTH_SECRET || DEV_SERVICE_DEFAULTS.BETTER_AUTH_SECRET,
        ENCRYPTION_KEY: source.ENCRYPTION_KEY || DEV_SERVICE_DEFAULTS.ENCRYPTION_KEY,
      };
  const result = apiEnvSchema.safeParse(input);
  if (!result.success) {
    const issues = result.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
    throw new Error(`Invalid API environment: ${issues}`);
  }
  return result.data;
}
