import type { Prisma, PrismaClient } from '@tradejournal/db';
import { accountCreateSchema, accountUpdateSchema, type AccountDto } from '@tradejournal/shared';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { notFound, parseOr400 } from '../http.js';
import { rebuildAccountTrades } from '../services/trade-builder.js';

const WITH_COUNT = { _count: { select: { trades: true } } } as const;
type AccountRow = Prisma.AccountGetPayload<{ include: typeof WITH_COUNT }>;

export function toAccountDto(a: AccountRow): AccountDto {
  return {
    id: a.id,
    name: a.name,
    broker: a.broker,
    currency: a.currency,
    timezone: a.timezone,
    type: a.type,
    pnlMethod: a.pnlMethod,
    status: a.status,
    initialBalance: a.initialBalance.toString(),
    exchangeCalendar: a.exchangeCalendar,
    archivedAt: a.archivedAt?.toISOString() ?? null,
    createdAt: a.createdAt.toISOString(),
    updatedAt: a.updatedAt.toISOString(),
    tradeCount: a._count.trades,
  };
}

const idParams = z.object({ id: z.string().min(1) });
const listQuery = z.object({ includeArchived: z.enum(['true', 'false']).optional() });

export async function accountRoutes(app: FastifyInstance, { prisma }: { prisma: PrismaClient }) {
  /** Ownership check: another user's account is indistinguishable from a missing one. */
  async function findOwned(userId: string, id: string): Promise<AccountRow> {
    const account = await prisma.account.findFirst({ where: { id, userId }, include: WITH_COUNT });
    if (!account) throw notFound('Account not found');
    return account;
  }

  app.get('/api/accounts', async (request) => {
    const { includeArchived } = parseOr400(listQuery, request.query);
    const rows = await prisma.account.findMany({
      where: {
        userId: request.userId,
        ...(includeArchived === 'true' ? {} : { archivedAt: null }),
      },
      include: WITH_COUNT,
      orderBy: [{ archivedAt: { sort: 'asc', nulls: 'first' } }, { createdAt: 'asc' }],
    });
    return rows.map(toAccountDto);
  });

  app.post('/api/accounts', async (request, reply) => {
    const input = parseOr400(accountCreateSchema, request.body);
    const user = await prisma.user.findUniqueOrThrow({
      where: { id: request.userId },
      select: { currency: true, timezone: true, defaultPnlMethod: true },
    });
    const account = await prisma.account.create({
      data: {
        userId: request.userId,
        name: input.name,
        broker: input.broker ?? null,
        type: input.type,
        initialBalance: input.initialBalance,
        exchangeCalendar: input.exchangeCalendar ?? null,
        currency: input.currency ?? user.currency,
        timezone: input.timezone ?? user.timezone,
        pnlMethod: input.pnlMethod ?? user.defaultPnlMethod,
      },
      include: WITH_COUNT,
    });
    return reply.status(201).send(toAccountDto(account));
  });

  app.get('/api/accounts/:id', async (request) => {
    const { id } = parseOr400(idParams, request.params);
    return toAccountDto(await findOwned(request.userId, id));
  });

  app.patch('/api/accounts/:id', async (request) => {
    const { id } = parseOr400(idParams, request.params);
    const input = parseOr400(accountUpdateSchema, request.body);
    const before = await findOwned(request.userId, id);
    await prisma.account.update({ where: { id }, data: input });
    // The costing method changes how partial exits realize P&L: recompute the trades.
    if (input.pnlMethod && input.pnlMethod !== before.pnlMethod) {
      await rebuildAccountTrades(prisma, { userId: request.userId, accountId: id });
    }
    return toAccountDto(await findOwned(request.userId, id));
  });

  // Recompute this account's trades from its executions (used after imports/edits).
  app.post('/api/accounts/:id/rebuild', async (request) => {
    const { id } = parseOr400(idParams, request.params);
    await findOwned(request.userId, id);
    return rebuildAccountTrades(prisma, { userId: request.userId, accountId: id });
  });

  // Archive keeps every trade but removes the account from analytics (see trades.ts).
  app.post('/api/accounts/:id/archive', async (request) => {
    const { id } = parseOr400(idParams, request.params);
    const existing = await findOwned(request.userId, id);
    const account = await prisma.account.update({
      where: { id },
      data: { archivedAt: existing.archivedAt ?? new Date() },
      include: WITH_COUNT,
    });
    return toAccountDto(account);
  });

  app.post('/api/accounts/:id/unarchive', async (request) => {
    const { id } = parseOr400(idParams, request.params);
    await findOwned(request.userId, id);
    const account = await prisma.account.update({
      where: { id },
      data: { archivedAt: null },
      include: WITH_COUNT,
    });
    return toAccountDto(account);
  });

  // Permanent: cascades to the account's trades and executions.
  app.delete('/api/accounts/:id', async (request, reply) => {
    const { id } = parseOr400(idParams, request.params);
    await findOwned(request.userId, id);
    await prisma.account.delete({ where: { id } });
    return reply.status(204).send();
  });
}
