import { randomUUID } from 'node:crypto';
import { createPrismaClient, type PrismaClient } from '@tradejournal/db';
import { parseApiEnv } from '@tradejournal/shared';
import type { FastifyInstance, LightMyRequestResponse } from 'fastify';
import { buildApp } from '../src/app.js';
import { createMemoryMailer } from '../src/mailer.js';
import { createServices } from '../src/services.js';
import { TEST_DATABASE_URL } from './db-url.js';

export const APP_URL = 'http://localhost:3000';
export const PASSWORD = 'correct-horse-battery';

export interface Harness {
  app: FastifyInstance;
  prisma: PrismaClient;
  mailer: ReturnType<typeof createMemoryMailer>;
  close(): Promise<void>;
}

/** Stand-in for a broker API: requests are answered by the test. */
export type FakeFetch = (url: string, init?: RequestInit) => Promise<Response>;

export function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

export async function createHarness(opts: { fetch?: FakeFetch } = {}): Promise<Harness> {
  const prisma = createPrismaClient(TEST_DATABASE_URL);
  const mailer = createMemoryMailer();
  const env = parseApiEnv({
    NODE_ENV: 'test',
    DATABASE_URL: TEST_DATABASE_URL,
    APP_URL,
    GITHUB_CLIENT_ID: 'test-github-id',
    GITHUB_CLIENT_SECRET: 'test-github-secret',
    ZERODHA_API_KEY: 'kite-test-key',
    ZERODHA_API_SECRET: 'kite-test-secret',
    IMPORT_MAX_BYTES: '200000',
  });
  const app = await buildApp({
    version: 'test',
    corsOrigin: env.CORS_ORIGIN,
    probes: { database: async () => true, redis: async () => true },
    // Jobs run inline, so each request returns after its job finished.
    services: createServices(env, {
      prisma,
      mailer,
      fetch: opts.fetch ?? (() => Promise.reject(new Error('no network in tests'))),
    }),
  });
  return {
    app,
    prisma,
    mailer,
    async close() {
      await app.close();
      await prisma.$disconnect();
    },
  };
}

/** `name=value; name2=value2` from a response's Set-Cookie headers. */
export function cookieFrom(res: LightMyRequestResponse): string {
  const raw = res.headers['set-cookie'];
  const list = Array.isArray(raw) ? raw : raw ? [raw] : [];
  return list.map((c) => c.split(';')[0]).join('; ');
}

export function uniqueEmail(label = 'user'): string {
  return `${label}-${randomUUID().slice(0, 8)}@example.test`;
}

export interface TestUser {
  id: string;
  email: string;
  cookie: string;
}

export async function signUp(app: FastifyInstance, label = 'user'): Promise<TestUser> {
  const email = uniqueEmail(label);
  const res = await app.inject({
    method: 'POST',
    url: '/api/auth/sign-up/email',
    headers: { origin: APP_URL },
    payload: { name: `Test ${label}`, email, password: PASSWORD },
  });
  if (res.statusCode !== 200) throw new Error(`sign-up failed: ${res.statusCode} ${res.body}`);
  const body = res.json<{ user: { id: string } }>();
  return { id: body.user.id, email, cookie: cookieFrom(res) };
}

/** Multipart upload as `user`: one file plus text fields, from the trusted origin. */
export function upload(
  app: FastifyInstance,
  user: TestUser,
  url: string,
  file: { name: string; content: Buffer | string },
  fields: Record<string, string>,
) {
  const boundary = `----tjtest${randomUUID().replace(/-/g, '')}`;
  const crlf = '\r\n';
  const parts: Buffer[] = Object.entries(fields).map(([name, value]) =>
    Buffer.from(
      `--${boundary}${crlf}Content-Disposition: form-data; name="${name}"${crlf}${crlf}${value}${crlf}`,
    ),
  );
  parts.push(
    Buffer.from(
      `--${boundary}${crlf}Content-Disposition: form-data; name="file"; filename="${file.name}"${crlf}` +
        `Content-Type: application/octet-stream${crlf}${crlf}`,
    ),
    Buffer.isBuffer(file.content) ? file.content : Buffer.from(file.content),
    Buffer.from(`${crlf}--${boundary}--${crlf}`),
  );
  return app.inject({
    method: 'POST',
    url,
    headers: {
      cookie: user.cookie,
      origin: APP_URL,
      'content-type': `multipart/form-data; boundary=${boundary}`,
    },
    payload: Buffer.concat(parts),
  });
}

/** Authenticated JSON request as `user`, sent from the trusted app origin. */
export function as(app: FastifyInstance, user: TestUser) {
  const call = (method: 'GET' | 'POST' | 'PATCH' | 'DELETE', url: string, payload?: object) =>
    app.inject({
      method,
      url,
      headers: { cookie: user.cookie, origin: APP_URL },
      ...(payload ? { payload } : {}),
    });
  return {
    get: (url: string) => call('GET', url),
    post: (url: string, payload?: object) => call('POST', url, payload),
    patch: (url: string, payload: object) => call('PATCH', url, payload),
    del: (url: string) => call('DELETE', url),
  };
}
