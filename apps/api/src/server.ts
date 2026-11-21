import { createPrismaClient } from '@tradejournal/db';
import { parseApiEnv } from '@tradejournal/shared';
import { Redis } from 'ioredis';
import { buildApp } from './app.js';
import { createBullQueue } from './jobs.js';
import { createLogMailer, createSmtpMailer, type Mailer } from './mailer.js';
import { createServices } from './services.js';

const VERSION = '0.1.0';

async function main(): Promise<void> {
  const env = parseApiEnv(process.env);

  const prisma = createPrismaClient(env.DATABASE_URL);
  const redis = new Redis(env.REDIS_URL, {
    lazyConnect: true,
    maxRetriesPerRequest: 1,
    enableOfflineQueue: false,
  });
  // Without this listener ioredis logs every failed reconnect as an unhandled error.
  redis.on('error', () => undefined);
  redis.connect().catch(() => undefined);

  // The log mailer needs the app logger, which exists only after buildApp; defer to it.
  let logMail: (obj: object, msg: string) => void = () => undefined;
  const mailer: Mailer = env.SMTP_URL
    ? createSmtpMailer(env.SMTP_URL, env.MAIL_FROM)
    : createLogMailer((obj, msg) => logMail(obj, msg));

  const services = createServices(env, { prisma, mailer });
  // Background jobs: BullMQ when Redis answers. Dev without Redis falls back to inline
  // processing; production never does (it must not silently lose its scheduler).
  const redisUp = await Promise.race([
    redis
      .ping()
      .then((r) => r === 'PONG')
      .catch(() => false),
    new Promise<boolean>((resolve) => setTimeout(() => resolve(false), 2000)),
  ]);
  let jobsMode = 'inline';
  if (!env.JOBS_INLINE && (redisUp || env.NODE_ENV === 'production')) {
    services.queue = await createBullQueue({
      connection: new Redis(env.REDIS_URL, { maxRetriesPerRequest: null }),
      handler: () => services.jobHandler,
      syncEveryMinutes: env.SYNC_INTERVAL_MINUTES,
    });
    jobsMode = 'bullmq';
  }

  const app = await buildApp({
    version: VERSION,
    corsOrigin: env.CORS_ORIGIN,
    services,
    logger: {
      level: env.LOG_LEVEL,
      ...(env.NODE_ENV === 'development' ? { transport: { target: 'pino-pretty' } } : {}),
    },
    probes: {
      database: async () => {
        await prisma.$queryRaw`SELECT 1`;
        return true;
      },
      redis: async () => (await redis.ping()) === 'PONG',
    },
  });

  logMail = (obj, msg) => app.log.info(obj, msg);
  app.log.info({ jobs: jobsMode }, 'background jobs ready');
  if (jobsMode === 'inline' && !env.JOBS_INLINE) {
    app.log.warn('Redis unavailable: imports run inline and scheduled broker sync is off');
  }
  if (env.NODE_ENV === 'production' && !env.SMTP_URL) {
    app.log.warn('SMTP_URL is not set: password-reset emails will only be logged');
  }

  const shutdown = async (signal: string): Promise<void> => {
    app.log.info({ signal }, 'shutting down');
    await app.close();
    await services.queue.close();
    await prisma.$disconnect();
    redis.disconnect();
    process.exit(0);
  };
  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));

  await app.listen({ port: env.API_PORT, host: env.API_HOST });
}

main().catch((err: unknown) => {
  process.stderr.write(`Fatal: ${err instanceof Error ? err.message : String(err)}\n`);
  process.exit(1);
});
