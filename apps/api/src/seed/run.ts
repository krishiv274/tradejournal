// CLI: pnpm db:seed — creates the demo user (idempotent: replaces an existing demo user).
import { createPrismaClient } from '@tradejournal/db';
import { parseApiEnv } from '@tradejournal/shared';
import { createMemoryMailer } from '../mailer.js';
import { createServices } from '../services.js';
import { DEMO_EMAIL, DEMO_PASSWORD, seedDemo } from './demo.js';

async function main(): Promise<void> {
  const env = parseApiEnv(process.env);
  const prisma = createPrismaClient(env.DATABASE_URL);
  try {
    const { auth } = createServices(env, { prisma, mailer: createMemoryMailer() });
    const result = await seedDemo(prisma, auth);
    process.stdout.write(
      `Seeded demo user ${DEMO_EMAIL} / ${DEMO_PASSWORD}: ` +
        `${result.accounts} accounts, ${result.executions} executions → ${result.trades} trades.\n`,
    );
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err: unknown) => {
  process.stderr.write(`Seed failed: ${err instanceof Error ? err.stack : String(err)}\n`);
  process.exit(1);
});
