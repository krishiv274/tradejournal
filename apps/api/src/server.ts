import { createPrismaClient } from '@tradejournal/db';
import { parseApiEnv } from '@tradejournal/shared';
import { Redis } from 'ioredis';
import { buildApp } from './app.js';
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

  const app = await buildApp({
    version: VERSION,
    corsOrigin: env.CORS_ORIGIN,
    services: createServices(env, { prisma, mailer }),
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
  if (env.NODE_ENV === 'production' && !env.SMTP_URL) {
    app.log.warn('SMTP_URL is not set: password-reset emails will only be logged');
  }

  const shutdown = async (signal: string): Promise<void> => {
    app.log.info({ signal }, 'shutting down');
    await app.close();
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
