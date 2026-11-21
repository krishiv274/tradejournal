import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { ADMIN_DATABASE_URL, TEST_DATABASE_URL } from './db-url.js';

/** Creates (once) and migrates the integration-test database, then empties it. */
export default async function setup(): Promise<void> {
  const admin = new pg.Client({ connectionString: ADMIN_DATABASE_URL });
  await admin.connect();
  const exists = await admin.query(`SELECT 1 FROM pg_database WHERE datname = 'tradejournal_test'`);
  if (exists.rowCount === 0) await admin.query(`CREATE DATABASE tradejournal_test`);
  await admin.end();

  const dbPackage = fileURLToPath(new URL('../../../packages/db', import.meta.url));
  execSync('pnpm exec prisma migrate deploy', {
    cwd: dbPackage,
    env: { ...process.env, DATABASE_URL: TEST_DATABASE_URL },
    stdio: 'pipe',
  });

  const db = new pg.Client({ connectionString: TEST_DATABASE_URL });
  await db.connect();
  await db.query(`TRUNCATE users, verifications CASCADE`);
  await db.end();
}
