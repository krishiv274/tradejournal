import cors from '@fastify/cors';
import type { PrismaClient } from '@tradejournal/db';
import type { HealthResponse } from '@tradejournal/shared';
import Fastify, { type FastifyInstance, type FastifyServerOptions } from 'fastify';
import type { Auth } from './auth.js';
import { reportError, type ErrorReporter } from './errors.js';
import { HttpError } from './http.js';
import type { BrokerConnector } from './connectors/index.js';
import type { SecretBox } from './crypto.js';
import type { JobHandler, JobQueue } from './jobs.js';
import { authRoutes } from './routes/auth.js';
import { protectedRoutes } from './routes/protected.js';

/** A dependency probe resolves true when healthy. It must never hang forever. */
export type HealthProbe = () => Promise<boolean>;

export interface AppDeps {
  version: string;
  corsOrigin: string;
  probes: { database: HealthProbe; redis: HealthProbe };
  logger?: FastifyServerOptions['logger'];
  errorReporter?: ErrorReporter;
  probeTimeoutMs?: number;
  /** Database + auth. Omitted in unit tests that only exercise /health. */
  services?: AppServices;
}

export interface AppServices {
  prisma: PrismaClient;
  auth: Auth;
  /** Public web origin (Better Auth baseURL). */
  appUrl: string;
  trustedOrigins: string[];
  oauthProviders: string[];
  /** Encrypts broker tokens at rest. */
  box: SecretBox;
  connectors: Map<string, BrokerConnector>;
  /** HMAC key for OAuth state. */
  stateSecret: string;
  maxImportBytes: number;
  /** Background jobs (inline or BullMQ); replaceable before buildApp. */
  queue: JobQueue;
  jobHandler: JobHandler;
}

async function runProbe(probe: HealthProbe, timeoutMs: number): Promise<'up' | 'down'> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<boolean>((resolve) => {
    timer = setTimeout(() => resolve(false), timeoutMs);
  });
  try {
    return (await Promise.race([probe(), timeout])) ? 'up' : 'down';
  } catch {
    return 'down';
  } finally {
    clearTimeout(timer);
  }
}

export async function buildApp(deps: AppDeps): Promise<FastifyInstance> {
  const app = Fastify({ logger: deps.logger ?? false });
  const timeoutMs = deps.probeTimeoutMs ?? 1500;

  await app.register(cors, { origin: deps.corsOrigin.split(',').map((o) => o.trim()) });

  app.setErrorHandler((error, request, reply) => {
    const statusCode =
      typeof (error as { statusCode?: unknown }).statusCode === 'number'
        ? (error as { statusCode: number }).statusCode
        : 500;
    if (statusCode >= 500) {
      request.log.error({ err: error }, 'unhandled error');
      reportError(deps.errorReporter, error, { url: request.url, method: request.method });
    }
    const issues = error instanceof HttpError ? error.issues : undefined;
    void reply.status(statusCode).send({
      error: statusCode >= 500 ? 'Internal Server Error' : (error as Error).message,
      ...(issues ? { issues } : {}),
    });
  });

  // Always 200 so load balancers can distinguish "process alive" from "deps down";
  // the body's status says whether dependencies are healthy.
  app.get('/health', async (): Promise<HealthResponse> => {
    const [database, redis] = await Promise.all([
      runProbe(deps.probes.database, timeoutMs),
      runProbe(deps.probes.redis, timeoutMs),
    ]);
    return {
      status: database === 'up' && redis === 'up' ? 'ok' : 'degraded',
      version: deps.version,
      uptimeSeconds: process.uptime(),
      timestamp: new Date().toISOString(),
      checks: { database, redis },
    };
  });

  if (deps.services) {
    const { auth, appUrl, oauthProviders } = deps.services;
    await app.register(authRoutes, { auth, appUrl, oauthProviders });
    await app.register(protectedRoutes, deps.services);
  }

  return app;
}
