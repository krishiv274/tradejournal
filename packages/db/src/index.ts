import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from './generated/prisma/client.js';

// Re-export the generated client surface: PrismaClient, the Prisma namespace
// (Prisma.Decimal, error classes, input types) and every enum.
export * from './generated/prisma/client.js';

export function createPrismaClient(connectionString: string): PrismaClient {
  return new PrismaClient({ adapter: new PrismaPg({ connectionString }) });
}
