import { defineConfig } from 'prisma/config';

// The URL is only used by migrate/studio; `prisma generate` works without a live DB.
export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations' },
  datasource: {
    url:
      process.env.DATABASE_URL ??
      'postgresql://tradejournal:tradejournal@localhost:5432/tradejournal?schema=public',
  },
});
