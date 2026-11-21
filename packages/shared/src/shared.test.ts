import { describe, expect, it } from 'vitest';
import { DEV_SERVICE_DEFAULTS, healthResponseSchema, parseApiEnv } from './index.js';

const baseEnv = {
  DATABASE_URL: 'postgresql://u:p@localhost:5432/db',
  REDIS_URL: 'redis://localhost:6379',
};

describe('parseApiEnv', () => {
  it('applies defaults', () => {
    const env = parseApiEnv(baseEnv);
    expect(env.API_PORT).toBe(4000);
    expect(env.NODE_ENV).toBe('development');
    expect(env.SENTRY_DSN).toBeUndefined();
  });

  it('coerces the port from a string', () => {
    expect(parseApiEnv({ ...baseEnv, API_PORT: '5050' }).API_PORT).toBe(5050);
  });

  it('treats an empty SENTRY_DSN as unset', () => {
    expect(parseApiEnv({ ...baseEnv, SENTRY_DSN: '' }).SENTRY_DSN).toBeUndefined();
  });

  it('falls back to docker-compose service URLs outside production', () => {
    const env = parseApiEnv({});
    expect(env.DATABASE_URL).toBe(DEV_SERVICE_DEFAULTS.DATABASE_URL);
    expect(env.REDIS_URL).toBe(DEV_SERVICE_DEFAULTS.REDIS_URL);
  });

  it('fails fast in production with a readable message when required vars are missing', () => {
    expect(() => parseApiEnv({ NODE_ENV: 'production' })).toThrow(/DATABASE_URL/);
    expect(() => parseApiEnv({ NODE_ENV: 'production', ...baseEnv, REDIS_URL: '' })).toThrow(
      /REDIS_URL/,
    );
  });

  it('rejects an invalid port', () => {
    expect(() => parseApiEnv({ ...baseEnv, API_PORT: '99999' })).toThrow(/API_PORT/);
  });
});

describe('healthResponseSchema', () => {
  const valid = {
    status: 'degraded',
    version: '0.1.0',
    uptimeSeconds: 1.5,
    timestamp: new Date().toISOString(),
    checks: { database: 'up', redis: 'down' },
  };

  it('accepts a valid payload', () => {
    expect(healthResponseSchema.parse(valid).status).toBe('degraded');
  });

  it('rejects an unknown status', () => {
    expect(() => healthResponseSchema.parse({ ...valid, status: 'great' })).toThrow();
  });
});
