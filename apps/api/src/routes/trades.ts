import { money, sumMoney, type Money } from '@tradejournal/core';
import type { Prisma, PrismaClient } from '@tradejournal/db';
import type { TradeSummary } from '@tradejournal/shared';
import type { FastifyInstance } from 'fastify';

/**
 * The analytics scope every dashboard/report query starts from: the user's own
 * trades on accounts that are not archived. Archived accounts keep their data;
 * it is simply excluded here (Phase 1 AC).
 */
export function analyticsTradeScope(userId: string): Prisma.TradeWhereInput {
  return { userId, account: { archivedAt: null } };
}

export async function tradeRoutes(app: FastifyInstance, { prisma }: { prisma: PrismaClient }) {
  app.get('/api/trades/summary', async (request): Promise<TradeSummary> => {
    const userId = request.userId;
    const [accounts, groups] = await Promise.all([
      prisma.account.findMany({
        where: { userId, archivedAt: null },
        select: { id: true, currency: true },
      }),
      prisma.trade.groupBy({
        by: ['accountId'],
        where: { ...analyticsTradeScope(userId), isOpen: false },
        _count: { _all: true },
        _sum: { netPnl: true, grossPnl: true, fees: true },
      }),
    ]);

    const currencyOf = new Map(accounts.map((a) => [a.id, a.currency]));
    const byCurrency = new Map<
      string,
      { tradeCount: number; pnl: Money[]; gross: Money[]; fees: Money[] }
    >();
    for (const g of groups) {
      const currency = currencyOf.get(g.accountId);
      if (!currency) continue;
      const bucket = byCurrency.get(currency) ?? { tradeCount: 0, pnl: [], gross: [], fees: [] };
      bucket.tradeCount += g._count._all;
      bucket.pnl.push(money(g._sum.netPnl?.toString() ?? '0'));
      bucket.gross.push(money(g._sum.grossPnl?.toString() ?? '0'));
      bucket.fees.push(money(g._sum.fees?.toString() ?? '0'));
      byCurrency.set(currency, bucket);
    }

    return {
      accountCount: accounts.length,
      tradeCount: [...byCurrency.values()].reduce((n, b) => n + b.tradeCount, 0),
      byCurrency: [...byCurrency.entries()]
        .map(([currency, b]) => ({
          currency,
          tradeCount: b.tradeCount,
          netPnl: sumMoney(b.pnl).toString(),
          grossPnl: sumMoney(b.gross).toString(),
          fees: sumMoney(b.fees).toString(),
        }))
        .sort((a, b) => a.currency.localeCompare(b.currency)),
    };
  });
}
