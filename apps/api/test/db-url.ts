/** Integration tests run against a dedicated database next to DATABASE_URL. */
const base =
  process.env.DATABASE_URL ??
  'postgresql://tradejournal:tradejournal@localhost:5432/tradejournal?schema=public';

function withDatabase(url: string, db: string): string {
  const u = new URL(url);
  u.pathname = `/${db}`;
  return u.toString();
}

export const TEST_DATABASE_URL = withDatabase(base, 'tradejournal_test');
export const ADMIN_DATABASE_URL = withDatabase(base, 'postgres');
