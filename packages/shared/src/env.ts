import { z } from 'zod';

/** Server-side env for apps/api. Parsed once at boot; invalid config fails fast. */
export const apiEnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  API_PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  API_HOST: z.string().default('0.0.0.0'),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  CORS_ORIGIN: z.string().default('http://localhost:3000'),
  DATABASE_URL: z.string().min(1),
  REDIS_URL: z.string().min(1),
  SENTRY_DSN: z
    .string()
    .optional()
    .transform((v) => (v ? v : undefined)),
});

export type ApiEnv = z.infer<typeof apiEnvSchema>;

/**
 * Local defaults matching docker-compose.yml, so a fresh clone runs without a
 * .env file. Never applied in production, where missing config must fail fast.
 */
export const DEV_SERVICE_DEFAULTS = {
  DATABASE_URL: 'postgresql://tradejournal:tradejournal@localhost:5432/tradejournal?schema=public',
  REDIS_URL: 'redis://localhost:6379',
} as const;

export function parseApiEnv(source: Record<string, string | undefined>): ApiEnv {
  const isProduction = source.NODE_ENV === 'production';
  const input = isProduction
    ? source
    : {
        ...source,
        DATABASE_URL: source.DATABASE_URL || DEV_SERVICE_DEFAULTS.DATABASE_URL,
        REDIS_URL: source.REDIS_URL || DEV_SERVICE_DEFAULTS.REDIS_URL,
      };
  const result = apiEnvSchema.safeParse(input);
  if (!result.success) {
    const issues = result.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
    throw new Error(`Invalid API environment: ${issues}`);
  }
  return result.data;
}
