import type { BrokerConnection, PrismaClient } from '@tradejournal/db';
import type { BrokerInfo, ConnectionDto } from '@tradejournal/shared';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { BrokerApiError, type BrokerConnector } from '../connectors/index.js';
import { signState, verifyState, type SecretBox } from '../crypto.js';
import { HttpError, notFound, parseOr400 } from '../http.js';
import type { JobQueue } from '../jobs.js';
import { sealSession } from '../services/sync.js';

export function toConnectionDto(c: BrokerConnection): ConnectionDto {
  return {
    id: c.id,
    accountId: c.accountId,
    broker: c.broker,
    status: c.status,
    externalAccountId: c.externalAccountId,
    syncEnabled: c.syncEnabled,
    lastSyncAt: c.lastSyncAt?.toISOString() ?? null,
    lastError: c.lastError,
    tokenExpiresAt: c.tokenExpiresAt?.toISOString() ?? null,
  };
}

export interface ConnectionDeps {
  prisma: PrismaClient;
  queue: JobQueue;
  box: SecretBox;
  connectors: Map<string, BrokerConnector>;
  appUrl: string;
  stateSecret: string;
}

interface OAuthState {
  userId: string;
  accountId: string;
  broker: string;
}

export async function connectionRoutes(app: FastifyInstance, deps: ConnectionDeps) {
  const { prisma } = deps;
  const redirectUri = (broker: string) => `${deps.appUrl}/api/connections/callback/${broker}`;

  async function ownedConnection(userId: string, id: string) {
    const c = await prisma.brokerConnection.findFirst({ where: { id, userId } });
    if (!c) throw notFound('Connection not found');
    return c;
  }

  app.get('/api/brokers', async (): Promise<BrokerInfo[]> =>
    [...deps.connectors.values()].map((c) => ({
      id: c.id,
      label: c.label,
      configured: c.configured,
      currencies: c.currencies,
    })),
  );

  app.get('/api/accounts/:id/connections', async (request) => {
    const { id } = parseOr400(z.object({ id: z.string() }), request.params);
    const rows = await prisma.brokerConnection.findMany({
      where: { accountId: id, userId: request.userId },
      orderBy: { createdAt: 'asc' },
    });
    return rows.map(toConnectionDto);
  });

  // Step 1: where to send the browser to log in at the broker.
  app.post('/api/accounts/:id/connections/:broker/authorize', async (request) => {
    const { id, broker } = parseOr400(
      z.object({ id: z.string(), broker: z.string() }),
      request.params,
    );
    const account = await prisma.account.findFirst({ where: { id, userId: request.userId } });
    if (!account) throw notFound('Account not found');
    const connector = deps.connectors.get(broker);
    if (!connector) throw notFound('Unknown broker');
    if (!connector.configured)
      throw new HttpError(409, `${connector.label} is not configured on this server`);
    const state = signState(
      { userId: request.userId, accountId: id, broker } satisfies OAuthState,
      deps.stateSecret,
    );
    return { url: connector.authorizeUrl(state, redirectUri(broker)) };
  });

  // Step 2: the broker redirects the browser here (same-origin, so the session cookie is sent).
  app.get('/api/connections/callback/:broker', async (request, reply) => {
    const { broker } = parseOr400(z.object({ broker: z.string() }), request.params);
    const query = request.query as Record<string, string | undefined>;
    const back = (params: Record<string, string>) =>
      reply.redirect(`${deps.appUrl}/settings/accounts?${new URLSearchParams(params)}`);

    const state = query.state ? verifyState<OAuthState>(query.state, deps.stateSecret) : null;
    if (!state || state.broker !== broker || state.userId !== request.userId) {
      return back({
        connectError: 'The broker login link expired or was not for this session. Try again.',
      });
    }
    const connector = deps.connectors.get(broker);
    const code = connector?.codeFrom(query);
    if (!connector || !code)
      return back({ connectError: 'The broker did not return a login code.' });

    try {
      const session = await connector.exchange(code, redirectUri(broker));
      const data = {
        status: 'ACTIVE' as const,
        credentialsEnc: sealSession(deps.box, session),
        externalAccountId: session.externalAccountId,
        tokenExpiresAt: session.expiresAt,
        lastError: null,
      };
      const conn = await prisma.brokerConnection.upsert({
        where: { accountId_broker: { accountId: state.accountId, broker } },
        create: { userId: state.userId, accountId: state.accountId, broker, ...data },
        update: data,
      });
      await deps.queue.enqueue({ kind: 'sync', connectionId: conn.id });
      return back({ connected: broker });
    } catch (err) {
      const message =
        err instanceof BrokerApiError ? err.message : 'Could not connect to the broker.';
      return back({ connectError: message });
    }
  });

  app.post('/api/connections/:id/sync', async (request) => {
    const { id } = parseOr400(z.object({ id: z.string() }), request.params);
    const c = await ownedConnection(request.userId, id);
    if (c.status === 'DISCONNECTED') throw new HttpError(409, 'Reconnect this broker first');
    await deps.queue.enqueue({ kind: 'sync', connectionId: c.id });
    return toConnectionDto(await prisma.brokerConnection.findUniqueOrThrow({ where: { id } }));
  });

  app.patch('/api/connections/:id', async (request) => {
    const { id } = parseOr400(z.object({ id: z.string() }), request.params);
    const { syncEnabled } = parseOr400(
      z.object({ syncEnabled: z.boolean() }).strict(),
      request.body,
    );
    await ownedConnection(request.userId, id);
    return toConnectionDto(
      await prisma.brokerConnection.update({ where: { id }, data: { syncEnabled } }),
    );
  });

  // Disconnect: forget the token; already-synced executions stay.
  app.delete('/api/connections/:id', async (request, reply) => {
    const { id } = parseOr400(z.object({ id: z.string() }), request.params);
    await ownedConnection(request.userId, id);
    await prisma.brokerConnection.delete({ where: { id } });
    return reply.status(204).send();
  });
}
