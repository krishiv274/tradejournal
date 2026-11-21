import type { PrismaClient } from '@tradejournal/db';
import { BrokerApiError, type BrokerConnector, type BrokerSession } from '../connectors/index.js';
import type { SecretBox } from '../crypto.js';
import { insertExecutions } from './import-runner.js';

export interface SyncDeps {
  prisma: PrismaClient;
  box: SecretBox;
  connectors: Map<string, BrokerConnector>;
}

interface StoredSession extends Omit<BrokerSession, 'expiresAt'> {
  expiresAt: string | null;
}

export function sealSession(box: SecretBox, s: BrokerSession): string {
  const stored: StoredSession = { ...s, expiresAt: s.expiresAt?.toISOString() ?? null };
  return box.seal(stored);
}

function openSession(box: SecretBox, sealed: string): BrokerSession {
  const s = box.open<StoredSession>(sealed);
  return { ...s, expiresAt: s.expiresAt ? new Date(s.expiresAt) : null };
}

/**
 * Pulls fills for one connection (ADR-022). Every run is recorded as an import
 * job (`sync:<broker>`) so it shows in import history. Failures never throw:
 * they set the connection to ERROR with a user-facing `lastError`, which the
 * UI shows until a later sync succeeds.
 */
export async function runSync(deps: SyncDeps, connectionId: string): Promise<void> {
  const conn = await deps.prisma.brokerConnection.findUnique({
    where: { id: connectionId },
    include: { account: { select: { timezone: true } } },
  });
  if (!conn || conn.status === 'DISCONNECTED' || !conn.credentialsEnc) return;

  const job = await deps.prisma.importJob.create({
    data: {
      userId: conn.userId,
      accountId: conn.accountId,
      source: `sync:${conn.broker}`,
      status: 'RUNNING',
    },
  });

  try {
    const connector = deps.connectors.get(conn.broker);
    if (!connector?.configured) {
      throw new BrokerApiError(`${conn.broker} sync is not configured on this server.`);
    }
    if (conn.tokenExpiresAt && conn.tokenExpiresAt <= new Date()) {
      throw new BrokerApiError(
        `${connector.label} session expired. Reconnect to resume syncing.`,
        true,
      );
    }
    const fills = await connector.fetchFills(
      openSession(deps.box, conn.credentialsEnc),
      conn.account.timezone,
    );
    const { inserted, duplicates } = await insertExecutions(
      deps.prisma,
      { userId: conn.userId, accountId: conn.accountId, importJobId: job.id, source: 'SYNC' },
      fills,
    );
    await deps.prisma.importJob.update({
      where: { id: job.id },
      data: {
        status: 'SUCCEEDED',
        rowCount: fills.length,
        importedCount: inserted,
        duplicateCount: duplicates,
        finishedAt: new Date(),
      },
    });
    await deps.prisma.brokerConnection.update({
      where: { id: conn.id },
      data: { status: 'ACTIVE', lastSyncAt: new Date(), lastError: null },
    });
  } catch (err) {
    const message =
      err instanceof BrokerApiError
        ? err.message
        : 'Sync failed unexpectedly. It will retry on the next run.';
    await deps.prisma.importJob.update({
      where: { id: job.id },
      data: { status: 'FAILED', error: message, finishedAt: new Date() },
    });
    await deps.prisma.brokerConnection.update({
      where: { id: conn.id },
      data: { status: 'ERROR', lastError: message },
    });
  }
}

/** Scheduled fan-out: every enabled connection that isn't broken or expired. */
export async function connectionsDueForSync(prisma: PrismaClient): Promise<string[]> {
  const rows = await prisma.brokerConnection.findMany({
    where: {
      syncEnabled: true,
      status: 'ACTIVE',
      OR: [{ tokenExpiresAt: null }, { tokenExpiresAt: { gt: new Date() } }],
    },
    select: { id: true },
  });
  return rows.map((r) => r.id);
}
