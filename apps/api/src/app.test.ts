import { healthResponseSchema } from '@tradejournal/shared';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildApp, type AppDeps } from './app.js';
import { reportError } from './errors.js';

const up = async () => true;
const down = async () => false;

function deps(overrides: Partial<AppDeps> = {}): AppDeps {
  return {
    version: '9.9.9',
    corsOrigin: 'http://localhost:3000',
    probes: { database: up, redis: up },
    ...overrides,
  };
}

describe('GET /health', () => {
  let close: (() => Promise<unknown>) | undefined;
  afterEach(async () => {
    await close?.();
  });

  async function get(d: AppDeps) {
    const app = await buildApp(d);
    close = () => app.close();
    return app.inject({ method: 'GET', url: '/health' });
  }

  it('reports ok when all dependencies are up', async () => {
    const res = await get(deps());
    expect(res.statusCode).toBe(200);
    const body = healthResponseSchema.parse(res.json());
    expect(body.status).toBe('ok');
    expect(body.version).toBe('9.9.9');
    expect(body.checks).toEqual({ database: 'up', redis: 'up' });
  });

  it('reports degraded (still 200) when a dependency is down', async () => {
    const res = await get(deps({ probes: { database: down, redis: up } }));
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ status: 'degraded', checks: { database: 'down' } });
  });

  it('treats a throwing probe as down', async () => {
    const boom = async (): Promise<boolean> => {
      throw new Error('connection refused');
    };
    const res = await get(deps({ probes: { database: up, redis: boom } }));
    expect(res.json()).toMatchObject({ status: 'degraded', checks: { redis: 'down' } });
  });

  it('times out a hanging probe instead of hanging the request', async () => {
    const hang = () => new Promise<boolean>(() => undefined);
    const res = await get(deps({ probes: { database: hang, redis: up }, probeTimeoutMs: 20 }));
    expect(res.json()).toMatchObject({ checks: { database: 'down' } });
  });

  it('sends CORS headers for the configured origin', async () => {
    const app = await buildApp(deps());
    close = () => app.close();
    const res = await app.inject({
      method: 'GET',
      url: '/health',
      headers: { origin: 'http://localhost:3000' },
    });
    expect(res.headers['access-control-allow-origin']).toBe('http://localhost:3000');
  });
});

describe('error handling', () => {
  it('hides 500 details from clients and reports them', async () => {
    const reporter = vi.fn();
    const app = await buildApp(deps({ errorReporter: reporter }));
    app.get('/boom', async () => {
      throw new Error('secret internals');
    });
    const res = await app.inject({ method: 'GET', url: '/boom' });
    await app.close();
    expect(res.statusCode).toBe(500);
    expect(res.json()).toEqual({ error: 'Internal Server Error' });
    expect(reporter).toHaveBeenCalledOnce();
  });

  it('passes 4xx messages through without reporting', async () => {
    const reporter = vi.fn();
    const app = await buildApp(deps({ errorReporter: reporter }));
    const res = await app.inject({ method: 'GET', url: '/nope' });
    await app.close();
    expect(res.statusCode).toBe(404);
    expect(reporter).not.toHaveBeenCalled();
  });

  it('survives a reporter that throws', () => {
    expect(() =>
      reportError(
        () => {
          throw new Error('reporter down');
        },
        new Error('x'),
        {},
      ),
    ).not.toThrow();
  });
});
