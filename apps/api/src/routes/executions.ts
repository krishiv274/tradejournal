import { randomUUID } from 'node:crypto';
import { FEE_DECIMALS, money, roundTo } from '@tradejournal/core';
import type { Execution, PrismaClient } from '@tradejournal/db';
import {
  executionInputSchema,
  executionUpdateSchema,
  manualTradeSchema,
  type ExecutionDto,
} from '@tradejournal/shared';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { notFound, parseOr400 } from '../http.js';
import { rebuildAccountTrades } from '../services/trade-builder.js';

export function toExecutionDto(e: Execution): ExecutionDto {
  return {
    id: e.id,
    accountId: e.accountId,
    symbol: e.symbol,
    side: e.side,
    quantity: e.quantity.toString(),
    price: e.price.toString(),
    fees: e.fees.toString(),
    executedAt: e.executedAt.toISOString(),
    multiplier: e.multiplier.toString(),
    assetClass: e.assetClass,
    source: e.source,
    externalId: e.externalId,
  };
}

const accountParams = z.object({ id: z.string().min(1) });
const listQuery = z.object({
  limit: z.coerce.number().int().min(1).max(500).default(100),
  before: z.iso.datetime().optional(),
  symbol: z.string().optional(),
});

/**
 * Manual entry and per-execution editing. Every write rebuilds the account's
 * trades with the engine, so trades, P&L and fills stay consistent.
 */
export async function executionRoutes(app: FastifyInstance, { prisma }: { prisma: PrismaClient }) {
  async function ownedAccount(userId: string, id: string) {
    const account = await prisma.account.findFirst({ where: { id, userId }, select: { id: true } });
    if (!account) throw notFound('Account not found');
    return account;
  }
  async function ownedExecution(userId: string, id: string) {
    const execution = await prisma.execution.findFirst({ where: { id, userId } });
    if (!execution) throw notFound('Execution not found');
    return execution;
  }
  const rebuild = (userId: string, accountId: string) =>
    rebuildAccountTrades(prisma, { userId, accountId });

  app.get('/api/accounts/:id/executions', async (request) => {
    const { id } = parseOr400(accountParams, request.params);
    const q = parseOr400(listQuery, request.query);
    await ownedAccount(request.userId, id);
    const rows = await prisma.execution.findMany({
      where: {
        accountId: id,
        userId: request.userId,
        ...(q.before ? { executedAt: { lt: new Date(q.before) } } : {}),
        ...(q.symbol ? { symbol: q.symbol.toUpperCase() } : {}),
      },
      orderBy: [{ executedAt: 'desc' }, { id: 'desc' }],
      take: q.limit,
    });
    return rows.map(toExecutionDto);
  });

  app.post('/api/accounts/:id/executions', async (request, reply) => {
    const { id } = parseOr400(accountParams, request.params);
    const input = parseOr400(executionInputSchema, request.body);
    await ownedAccount(request.userId, id);
    const row = await prisma.execution.create({
      data: {
        ...input,
        executedAt: new Date(input.executedAt),
        userId: request.userId,
        accountId: id,
        source: 'MANUAL',
        externalId: `manual:${randomUUID()}`,
      },
    });
    await rebuild(request.userId, id);
    return reply.status(201).send(toExecutionDto(row));
  });

  // A whole trade typed in by hand → entry fill (+ exit fill when closed).
  app.post('/api/accounts/:id/trades/manual', async (request, reply) => {
    const { id } = parseOr400(accountParams, request.params);
    const input = parseOr400(manualTradeSchema, request.body);
    await ownedAccount(request.userId, id);
    const group = randomUUID();
    const open = input.side === 'LONG' ? 'BUY' : 'SELL';
    const close = input.side === 'LONG' ? 'SELL' : 'BUY';
    const closed = input.exitPrice !== undefined && input.exitAt !== undefined;
    // Fees split evenly across the legs in Decimal; the exit takes the exact remainder.
    const totalFees = money(input.fees);
    const entryFees = closed ? roundTo(totalFees.dividedBy(2), FEE_DECIMALS) : totalFees;
    const exitFees = totalFees.minus(entryFees);
    const common = {
      userId: request.userId,
      accountId: id,
      symbol: input.symbol,
      quantity: input.quantity,
      multiplier: input.multiplier,
      assetClass: input.assetClass,
      source: 'MANUAL' as const,
    };
    await prisma.execution.createMany({
      data: [
        {
          ...common,
          side: open,
          price: input.entryPrice,
          fees: entryFees.toString(),
          executedAt: new Date(input.entryAt),
          externalId: `manual:${group}:entry`,
        },
        ...(closed
          ? [
              {
                ...common,
                side: close,
                price: input.exitPrice!,
                fees: exitFees.toString(),
                executedAt: new Date(input.exitAt!),
                externalId: `manual:${group}:exit`,
              } as const,
            ]
          : []),
      ],
    });
    const result = await rebuild(request.userId, id);
    return reply.status(201).send(result);
  });

  app.patch('/api/executions/:id', async (request) => {
    const { id } = parseOr400(accountParams, request.params);
    const input = parseOr400(executionUpdateSchema, request.body);
    const existing = await ownedExecution(request.userId, id);
    const row = await prisma.execution.update({
      where: { id },
      data: { ...input, ...(input.executedAt ? { executedAt: new Date(input.executedAt) } : {}) },
    });
    await rebuild(request.userId, existing.accountId);
    return toExecutionDto(row);
  });

  app.delete('/api/executions/:id', async (request, reply) => {
    const { id } = parseOr400(accountParams, request.params);
    const existing = await ownedExecution(request.userId, id);
    await prisma.execution.delete({ where: { id } });
    await rebuild(request.userId, existing.accountId);
    return reply.status(204).send();
  });
}
