// Proves every migration is reversible on a fresh database:
//   up (migrate deploy) → down (each down.sql, newest first) → schema empty → up again → in sync.
// Uses a throwaway database next to DATABASE_URL; never touches the main one.
// Run: pnpm --filter @tradejournal/db migrate:verify
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import pg from 'pg';

const baseUrl =
  process.env.DATABASE_URL ??
  'postgresql://tradejournal:tradejournal@localhost:5432/tradejournal?schema=public';
const scratchName = 'tradejournal_migverify';
const scratchUrl = withDatabase(baseUrl, scratchName);
const adminUrl = withDatabase(baseUrl, 'postgres');
const migrationsDir = join(import.meta.dirname, '..', 'prisma', 'migrations');

function withDatabase(url, db) {
  const u = new URL(url);
  u.pathname = `/${db}`;
  return u.toString();
}

function log(msg) {
  process.stdout.write(`[migrate:verify] ${msg}\n`);
}

function prisma(args) {
  const res = spawnSync('prisma', args, {
    shell: true,
    stdio: 'inherit',
    env: { ...process.env, DATABASE_URL: scratchUrl },
  });
  return res.status ?? 1;
}

async function withClient(url, fn) {
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  try {
    return await fn(client);
  } finally {
    await client.end();
  }
}

async function recreateScratch() {
  await withClient(adminUrl, async (c) => {
    await c.query(`DROP DATABASE IF EXISTS "${scratchName}" WITH (FORCE)`);
    await c.query(`CREATE DATABASE "${scratchName}"`);
  });
}

async function userObjects(client) {
  const tables = await client.query(
    `SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`,
  );
  const types = await client.query(
    `SELECT t.typname FROM pg_type t JOIN pg_namespace n ON n.oid = t.typnamespace
     WHERE n.nspname = 'public' AND t.typtype = 'e'`,
  );
  return [...tables.rows.map((r) => r.tablename), ...types.rows.map((r) => r.typname)];
}

async function main() {
  const migrations = readdirSync(migrationsDir, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name)
    .sort();

  const missing = migrations.filter((m) => !existsSync(join(migrationsDir, m, 'down.sql')));
  if (missing.length) throw new Error(`Missing down.sql for: ${missing.join(', ')}`);

  log(`fresh database ${scratchName}`);
  await recreateScratch();

  log(`up: applying ${migrations.length} migration(s)`);
  if (prisma(['migrate', 'deploy']) !== 0) throw new Error('migrate deploy failed');

  await withClient(scratchUrl, async (c) => {
    if ((await userObjects(c)).length === 0) throw new Error('up produced no tables');
    for (const m of [...migrations].reverse()) {
      log(`down: ${m}`);
      await c.query(readFileSync(join(migrationsDir, m, 'down.sql'), 'utf8'));
      await c.query(`DELETE FROM _prisma_migrations WHERE migration_name = $1`, [m]);
    }
    const left = await userObjects(c);
    if (left.length) throw new Error(`down left objects behind: ${left.join(', ')}`);
  });
  log('down: schema is empty');

  log('up again');
  if (prisma(['migrate', 'deploy']) !== 0) throw new Error('second migrate deploy failed');

  const drift = prisma([
    'migrate',
    'diff',
    '--from-config-datasource',
    '--to-schema',
    'prisma/schema.prisma',
    '--exit-code',
  ]);
  if (drift !== 0) throw new Error('database drifted from schema.prisma after up/down/up');

  await withClient(adminUrl, (c) => c.query(`DROP DATABASE "${scratchName}" WITH (FORCE)`));
  log('OK — migrations are reversible and match schema.prisma');
}

main().catch((err) => {
  process.stderr.write(`[migrate:verify] FAILED: ${err instanceof Error ? err.message : err}\n`);
  process.exit(1);
});
