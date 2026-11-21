import type { PrismaClient } from '@tradejournal/db';
import type { ApiEnv } from '@tradejournal/shared';
import type { AppServices } from './app.js';
import { createAuth, enabledOAuthProviders, type OAuthCredentials } from './auth.js';
import { createConnectors, type BrokerConnector, type FetchLike } from './connectors/index.js';
import { createSecretBox, type SecretBox } from './crypto.js';
import { createInlineQueue, type JobHandler } from './jobs.js';
import type { Mailer } from './mailer.js';
import { runImportJob } from './services/import-runner.js';
import { connectionsDueForSync, runSync } from './services/sync.js';

function credentials(id?: string, secret?: string): OAuthCredentials | undefined {
  return id && secret ? { clientId: id, clientSecret: secret } : undefined;
}

/** Origins allowed to make credentialed writes: the public app URL plus CORS_ORIGIN entries. */
export function trustedOriginsFor(env: Pick<ApiEnv, 'APP_URL' | 'CORS_ORIGIN'>): string[] {
  const list = [env.APP_URL, ...env.CORS_ORIGIN.split(',')]
    .map((o) => o.trim().replace(/\/$/, ''))
    .filter(Boolean);
  return [...new Set(list)];
}

/** Dispatches background jobs. `services` is read lazily so the queue can be swapped. */
export function createJobHandler(
  services: () => {
    prisma: PrismaClient;
    box: SecretBox;
    connectors: Map<string, BrokerConnector>;
    queue: AppServices['queue'];
  },
): JobHandler {
  return async (payload) => {
    const s = services();
    switch (payload.kind) {
      case 'import':
        return runImportJob(s.prisma, payload.importJobId, Buffer.from(payload.file, 'base64'));
      case 'sync':
        return runSync(s, payload.connectionId);
      case 'sync-all':
        for (const connectionId of await connectionsDueForSync(s.prisma)) {
          await s.queue.enqueue({ kind: 'sync', connectionId });
        }
    }
  };
}

/**
 * Builds everything routes need. Jobs run inline by default; server.ts swaps in
 * the BullMQ queue when Redis is available (ADR-021).
 */
export function createServices(
  env: ApiEnv,
  deps: { prisma: PrismaClient; mailer: Mailer; fetch?: FetchLike },
): AppServices {
  const oauth = {
    github: credentials(env.GITHUB_CLIENT_ID, env.GITHUB_CLIENT_SECRET),
    google: credentials(env.GOOGLE_CLIENT_ID, env.GOOGLE_CLIENT_SECRET),
  };
  const trustedOrigins = trustedOriginsFor(env);
  const appUrl = env.APP_URL.replace(/\/$/, '');
  const auth = createAuth({
    prisma: deps.prisma,
    secret: env.BETTER_AUTH_SECRET,
    appUrl,
    trustedOrigins,
    mailer: deps.mailer,
    rateLimit: env.NODE_ENV === 'production',
    ...oauth,
  });
  const services: AppServices = {
    prisma: deps.prisma,
    auth,
    appUrl,
    trustedOrigins,
    oauthProviders: enabledOAuthProviders(oauth),
    box: createSecretBox(env.ENCRYPTION_KEY),
    connectors: createConnectors(env, deps.fetch),
    stateSecret: env.BETTER_AUTH_SECRET,
    maxImportBytes: env.IMPORT_MAX_BYTES,
    queue: createInlineQueue(() => services.jobHandler),
    jobHandler: createJobHandler(() => services),
  };
  return services;
}
