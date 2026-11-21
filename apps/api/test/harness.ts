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

export async function createHarness(): Promise<Harness> {
  const prisma = createPrismaClient(TEST_DATABASE_URL);
  const mailer = createMemoryMailer();
  const env = parseApiEnv({
    NODE_ENV: 'test',
    DATABASE_URL: TEST_DATABASE_URL,
    APP_URL,
    GITHUB_CLIENT_ID: 'test-github-id',
    GITHUB_CLIENT_SECRET: 'test-github-secret',
  });
  const app = await buildApp({
    version: 'test',
    corsOrigin: env.CORS_ORIGIN,
    probes: { database: async () => true, redis: async () => true },
    services: createServices(env, { prisma, mailer }),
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
