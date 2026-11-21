import { createPrismaClient } from '@tradejournal/db';
import { parseApiEnv } from '@tradejournal/shared';
import { Redis } from 'ioredis';
import { buildApp } from './app.js';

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

  const app = await buildApp({
    version: VERSION,
    corsOrigin: env.CORS_ORIGIN,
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
