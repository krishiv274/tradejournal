import { buildTrades, rMultiple, type BuiltTrade } from '@tradejournal/core';
import type { Prisma, PrismaClient } from '@tradejournal/db';

export interface RebuildResult {
  trades: number;
  open: number;
  created: number;
  updated: number;
  removed: number;
}

type Tx = Prisma.TransactionClient;

function computedFields(t: BuiltTrade, initialRisk: Prisma.Decimal | null) {
  const closedR = !t.isOpen && initialRisk ? rMultiple(t.netPnl, initialRisk.toString()) : null;
  return {
    symbol: t.symbol,
    side: t.side,
    multiplier: t.multiplier.toString(),
    legGroup: t.legGroup,
    openedAt: t.openedAt,
    closedAt: t.closedAt,
    isOpen: t.isOpen,
    quantity: t.quantity.toString(),
    openQuantity: t.openQuantity.toString(),
    avgEntry: t.avgEntry.toDecimalPlaces(10).toString(),
    avgExit: t.avgExit?.toDecimalPlaces(10).toString() ?? null,
    fees: t.fees.toString(),
    grossPnl: t.grossPnl.toString(),
    netPnl: t.netPnl.toString(),
    rMultiple: closedR?.toDecimalPlaces(4).toString() ?? null,
  };
}

/**
 * Recomputes an account's trades from its executions with the account's costing
 * method (ADR-018). Trades are matched to existing rows by their first entry
 * execution and updated in place, so user annotations — notes, tags, strategy,
 * rating, initial risk, screenshots, rule checks, linked notes and replays —
 * survive. Rows no longer produced are deleted; fills are rewritten.
 */
export async function rebuildAccountTrades(
  prisma: PrismaClient,
  { userId, accountId }: { userId: string; accountId: string },
): Promise<RebuildResult> {
  return prisma.$transaction(
    async (tx: Tx) => {
      const account = await tx.account.findFirst({
        where: { id: accountId, userId },
        select: { pnlMethod: true },
      });
      if (!account) throw new Error(`account ${accountId} not found for user`);

      const executions = await tx.execution.findMany({
        where: { accountId, userId },
        orderBy: [{ executedAt: 'asc' }, { id: 'asc' }],
      });
      const assetClassOf = new Map(executions.map((e) => [e.id, e.assetClass]));
      const built = buildTrades(
        executions.map((e) => ({
          id: e.id,
          symbol: e.symbol,
          side: e.side,
          quantity: e.quantity.toString(),
          price: e.price.toString(),
          fees: e.fees.toString(),
          executedAt: e.executedAt,
          multiplier: e.multiplier.toString(),
          legGroup: e.legGroup,
        })),
        { method: account.pnlMethod },
      );

      const existing = await tx.trade.findMany({
        where: { accountId, userId, firstExecutionId: { not: null } },
        select: { id: true, firstExecutionId: true, initialRisk: true },
      });
      const byFirst = new Map(existing.map((t) => [t.firstExecutionId!, t]));

      await tx.tradeFill.deleteMany({ where: { trade: { accountId, userId } } });

      let created = 0;
      let updated = 0;
      const keep = new Set<string>();
      const fills: Prisma.TradeFillCreateManyInput[] = [];

      for (const t of built) {
        const match = byFirst.get(t.firstExecutionId);
        let tradeId: string;
        if (match) {
          await tx.trade.update({
            where: { id: match.id },
            data: computedFields(t, match.initialRisk),
          });
          tradeId = match.id;
          updated++;
        } else {
          const row = await tx.trade.create({
            data: {
              userId,
              accountId,
              firstExecutionId: t.firstExecutionId,
              assetClass: assetClassOf.get(t.firstExecutionId) ?? 'OTHER',
              ...computedFields(t, null),
            },
            select: { id: true },
          });
          tradeId = row.id;
          created++;
        }
        keep.add(tradeId);
        for (const f of t.fills) {
          fills.push({
            tradeId,
            executionId: f.executionId,
            role: f.role,
            quantity: f.quantity.toString(),
            fees: f.fees.toString(),
            realizedGross: f.realizedGross.toString(),
          });
        }
      }

      const stale = existing.filter((t) => !keep.has(t.id)).map((t) => t.id);
      if (stale.length) await tx.trade.deleteMany({ where: { id: { in: stale } } });
      if (fills.length) await tx.tradeFill.createMany({ data: fills });

      return {
        trades: built.length,
        open: built.filter((t) => t.isOpen).length,
        created,
        updated,
        removed: stale.length,
      };
    },
    { timeout: 120_000, maxWait: 10_000 },
  );
}
