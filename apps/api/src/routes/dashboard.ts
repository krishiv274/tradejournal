import {
  buildDashboard,
  localDate,
  money,
  sumMoney,
  type DashboardTrade,
} from '@tradejournal/core';
import type { Prisma, PrismaClient } from '@tradejournal/db';
import {
  DEFAULT_LAYOUT,
  dashboardQuerySchema,
  layoutSchema,
  templateCreateSchema,
  templateUpdateSchema,
  type DashboardDto,
  type DashboardOptions,
  type DashboardTemplateDto,
} from '@tradejournal/shared';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { HttpError, notFound, parseOr400 } from '../http.js';

const DAY_MS = 86_400_000;
/** Progress heatmap window when no date range is set. */
const PROGRESS_DAYS = 84;

const s = (v: { toString(): string } | null | undefined) => (v == null ? null : v.toString());

type TemplateRow = Prisma.DashboardTemplateGetPayload<object>;

function toTemplateDto(t: TemplateRow): DashboardTemplateDto {
  // A layout stored by an older version that no longer validates falls back to the default.
  const layout = layoutSchema.safeParse(t.layout);
  return {
    id: t.id,
    name: t.name,
    layout: layout.success ? layout.data : DEFAULT_LAYOUT,
    isDefault: t.isDefault,
    createdAt: t.createdAt.toISOString(),
    updatedAt: t.updatedAt.toISOString(),
  };
}

const idParams = z.object({ id: z.string().min(1) });

export async function dashboardRoutes(app: FastifyInstance, { prisma }: { prisma: PrismaClient }) {
  /**
   * Every widget's data in one response, computed by core's `buildDashboard` over the
   * user's closed trades on non-archived accounts of one currency.
   */
  app.get('/api/dashboard', async (request): Promise<DashboardDto> => {
    const userId = request.userId;
    const q = parseOr400(dashboardQuerySchema, request.query);
    const user = await prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: { timezone: true, currency: true },
    });
    const timeZone = user.timezone;

    const accounts = await prisma.account.findMany({
      where: {
        userId,
        archivedAt: null,
        ...(q.accountIds ? { id: { in: q.accountIds } } : {}),
      },
      select: { id: true, currency: true, initialBalance: true },
    });

    // Never sum across currencies: pick one and report the others.
    const tradeCounts = await prisma.trade.groupBy({
      by: ['accountId'],
      where: { userId, isOpen: false, accountId: { in: accounts.map((a) => a.id) } },
      _count: { _all: true },
    });
    const perCurrency = new Map<string, number>();
    for (const a of accounts) perCurrency.set(a.currency, perCurrency.get(a.currency) ?? 0);
    for (const g of tradeCounts) {
      const cur = accounts.find((a) => a.id === g.accountId)!.currency;
      perCurrency.set(cur, perCurrency.get(cur)! + g._count._all);
    }
    const currencies = [...perCurrency.keys()].sort();
    const currency =
      q.currency && perCurrency.has(q.currency)
        ? q.currency
        : perCurrency.has(user.currency)
          ? user.currency
          : ([...perCurrency.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? user.currency);
    const inScope = accounts.filter((a) => a.currency === currency);
    const otherCurrencyTrades = [...perCurrency.entries()]
      .filter(([c]) => c !== currency)
      .reduce((n, [, count]) => n + count, 0);

    // Coarse UTC window around the local date range; core applies the exact local rule.
    const closedAt: Prisma.DateTimeNullableFilter = { not: null };
    if (q.from) closedAt.gte = new Date(Date.parse(q.from) - DAY_MS);
    if (q.to) closedAt.lt = new Date(Date.parse(q.to) + 2 * DAY_MS);

    const rows = await prisma.trade.findMany({
      where: {
        userId,
        isOpen: false,
        netPnl: { not: null },
        closedAt,
        accountId: { in: inScope.map((a) => a.id) },
      },
      select: {
        id: true,
        accountId: true,
        symbol: true,
        side: true,
        assetClass: true,
        strategyId: true,
        openedAt: true,
        closedAt: true,
        quantity: true,
        avgEntry: true,
        avgExit: true,
        fees: true,
        grossPnl: true,
        netPnl: true,
        initialRisk: true,
        rMultiple: true,
        mae: true,
        mfe: true,
        tags: { select: { tagId: true } },
      },
    });

    const balanceOf = new Map(inScope.map((a) => [a.id, money(a.initialBalance.toString())]));
    const trades: DashboardTrade[] = rows.map((t) => ({
      id: t.id,
      accountId: t.accountId,
      symbol: t.symbol,
      side: t.side,
      assetClass: t.assetClass,
      currency,
      strategyId: t.strategyId,
      tagIds: t.tags.map((x) => x.tagId),
      entryPrice: money(t.avgEntry.toString()),
      exitPrice: money((t.avgExit ?? t.avgEntry).toString()),
      netPnl: money(t.netPnl!.toString()),
      grossPnl: t.grossPnl ? money(t.grossPnl.toString()) : undefined,
      fees: money(t.fees.toString()),
      openedAt: t.openedAt,
      closedAt: t.closedAt!,
      quantity: money(t.quantity.toString()),
      initialRisk: t.initialRisk ? money(t.initialRisk.toString()) : null,
      rMultiple: t.rMultiple ? money(t.rMultiple.toString()) : null,
      mae: t.mae ? money(t.mae.toString()) : null,
      mfe: t.mfe ? money(t.mfe.toString()) : null,
      accountBalance: balanceOf.get(t.accountId) ?? null,
    }));

    const initialBalance = sumMoney(balanceOf.values());
    const d = buildDashboard(trades, {
      filters: q,
      timeZone,
      unit: q.unit,
      initialBalance,
    });

    // Progress Tracker: rule adherence per day (rules are managed in Phase 8).
    const today = localDate(new Date(), timeZone);
    const progressFrom =
      q.from ?? localDate(new Date(Date.now() - PROGRESS_DAYS * DAY_MS), timeZone);
    const progressTo = q.to ?? today;
    const [rules, checks] = await Promise.all([
      prisma.progressRule.findMany({
        where: { userId, active: true },
        select: { id: true, name: true },
        orderBy: { createdAt: 'asc' },
      }),
      prisma.progressCheck.groupBy({
        by: ['date', 'followed'],
        where: {
          userId,
          rule: { active: true },
          date: { gte: new Date(progressFrom), lte: new Date(progressTo) },
        },
        _count: { _all: true },
      }),
    ]);
    const progressDays = new Map<string, { followed: number; total: number }>();
    for (const c of checks) {
      const date = c.date.toISOString().slice(0, 10);
      const day = progressDays.get(date) ?? { followed: 0, total: 0 };
      day.total += c._count._all;
      if (c.followed) day.followed += c._count._all;
      progressDays.set(date, day);
    }

    const u = d.unitSummary;
    return {
      currency,
      currencies,
      timeZone,
      unit: d.unit,
      tradeCount: d.tradeCount,
      excludedFromUnit: d.excludedFromUnit,
      otherCurrencyTrades,
      initialBalance: initialBalance.toString(),
      kpis: Object.fromEntries(
        Object.entries(d.kpis).map(([k, v]) => [k, s(v)]),
      ) as DashboardDto['kpis'],
      winLoss: {
        winners: u.winners,
        losers: u.losers,
        breakeven: u.breakeven,
        grossProfit: u.grossProfit.toString(),
        grossLoss: u.grossLoss.toString(),
        avgWin: s(u.avgWin),
        avgLoss: s(u.avgLoss),
        largestWin: s(u.largestWin),
        largestLoss: s(u.largestLoss),
      },
      edge: {
        score: d.edge.score.toString(),
        components: d.edge.components.map((c) => ({
          key: c.key,
          weight: c.weight,
          subscore: c.subscore.toDecimalPlaces(2).toString(),
        })),
      },
      equity: d.equity.map((p) => ({
        at: p.at.toISOString(),
        value: p.value.toString(),
        equity: p.equity.toString(),
        drawdown: p.drawdown.toString(),
      })),
      daily: d.daily.map((x) => ({
        date: x.date,
        pnl: x.pnl.toString(),
        cumulative: x.cumulative.toString(),
        trades: x.trades,
        wins: x.wins,
        losses: x.losses,
      })),
      calendar: d.calendar.map((x) => ({
        date: x.date,
        pnl: x.pnl.toString(),
        trades: x.trades,
        wins: x.wins,
        losses: x.losses,
        winRate: s(x.winRate),
        r: s(x.r),
      })),
      distributions: {
        width: s(d.distributions.width),
        pnl: d.distributions.pnl.map((b) => ({
          from: b.from.toString(),
          to: b.to.toString(),
          count: b.count,
        })),
        r: d.distributions.r.map((b) => ({
          from: b.from.toString(),
          to: b.to.toString(),
          count: b.count,
        })),
        dayOfWeek: d.distributions.dayOfWeek.map(bucketDto),
        hour: d.distributions.hour.map(bucketDto),
        duration: d.distributions.duration.map(bucketDto),
      },
      recent: d.recent.map(({ trade: t, value }) => ({
        id: t.id,
        accountId: t.accountId,
        symbol: t.symbol,
        side: t.side,
        openedAt: t.openedAt.toISOString(),
        closedAt: t.closedAt.toISOString(),
        netPnl: t.netPnl.toString(),
        value: s(value),
        rMultiple: s(t.rMultiple),
      })),
      progress: {
        rules,
        days: [...progressDays.entries()]
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([date, v]) => ({ date, ...v })),
      },
    };
  });

  /** Choices for the filter bar: only the user's own, non-archived data. */
  app.get('/api/dashboard/options', async (request): Promise<DashboardOptions> => {
    const userId = request.userId;
    const [accounts, symbols, strategies, tags] = await Promise.all([
      prisma.account.findMany({
        where: { userId, archivedAt: null },
        select: { id: true, name: true, currency: true, type: true },
        orderBy: { createdAt: 'asc' },
      }),
      prisma.trade.findMany({
        where: { userId, account: { archivedAt: null } },
        distinct: ['symbol'],
        select: { symbol: true },
        orderBy: { symbol: 'asc' },
      }),
      prisma.strategy.findMany({
        where: { userId, archivedAt: null },
        select: { id: true, name: true, color: true },
        orderBy: { name: 'asc' },
      }),
      prisma.tag.findMany({
        where: { userId },
        select: { id: true, name: true, category: true, color: true },
        orderBy: [{ category: 'asc' }, { name: 'asc' }],
      }),
    ]);
    return { accounts, symbols: symbols.map((x) => x.symbol), strategies, tags };
  });

  // ─────────────────────────────────────────── Templates

  /** Serialises template writes per user so "exactly one default" holds under races. */
  async function locked<T>(userId: string, fn: (tx: Prisma.TransactionClient) => Promise<T>) {
    return prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT 1 FROM (SELECT pg_advisory_xact_lock(hashtext(${userId}))) AS l`;
      return fn(tx);
    });
  }

  async function findOwned(userId: string, id: string) {
    const t = await prisma.dashboardTemplate.findFirst({ where: { id, userId } });
    if (!t) throw notFound('Template not found');
    return t;
  }

  app.get('/api/dashboard/templates', async (request) => {
    const userId = request.userId;
    const list = await locked(userId, async (tx) => {
      const existing = await tx.dashboardTemplate.findMany({
        where: { userId },
        orderBy: { createdAt: 'asc' },
      });
      if (existing.length) return existing;
      // First visit: every user starts with one default template.
      return [
        await tx.dashboardTemplate.create({
          data: { userId, name: 'Default', layout: DEFAULT_LAYOUT, isDefault: true },
        }),
      ];
    });
    return list.map(toTemplateDto);
  });

  app.post('/api/dashboard/templates', async (request, reply) => {
    const userId = request.userId;
    const input = parseOr400(templateCreateSchema, request.body);
    const created = await locked(userId, async (tx) => {
      const count = await tx.dashboardTemplate.count({ where: { userId } });
      if (count >= 20) throw new HttpError(400, 'You can keep at most 20 templates');
      const isDefault = input.isDefault === true || count === 0;
      if (isDefault) {
        await tx.dashboardTemplate.updateMany({ where: { userId }, data: { isDefault: false } });
      }
      return tx.dashboardTemplate.create({
        data: { userId, name: input.name, layout: input.layout ?? DEFAULT_LAYOUT, isDefault },
      });
    });
    return reply.status(201).send(toTemplateDto(created));
  });

  app.patch('/api/dashboard/templates/:id', async (request) => {
    const userId = request.userId;
    const { id } = parseOr400(idParams, request.params);
    const input = parseOr400(templateUpdateSchema, request.body);
    await findOwned(userId, id);
    const updated = await locked(userId, async (tx) => {
      if (input.isDefault) {
        await tx.dashboardTemplate.updateMany({
          where: { userId, id: { not: id } },
          data: { isDefault: false },
        });
      }
      return tx.dashboardTemplate.update({
        where: { id },
        data: {
          ...(input.name !== undefined ? { name: input.name } : {}),
          ...(input.layout !== undefined ? { layout: input.layout } : {}),
          ...(input.isDefault ? { isDefault: true } : {}),
        },
      });
    });
    return toTemplateDto(updated);
  });

  app.delete('/api/dashboard/templates/:id', async (request, reply) => {
    const userId = request.userId;
    const { id } = parseOr400(idParams, request.params);
    const template = await findOwned(userId, id);
    await locked(userId, async (tx) => {
      const others = await tx.dashboardTemplate.findMany({
        where: { userId, id: { not: id } },
        orderBy: { createdAt: 'asc' },
        select: { id: true },
      });
      if (!others.length) throw new HttpError(400, 'Keep at least one template');
      await tx.dashboardTemplate.delete({ where: { id } });
      // The oldest remaining template inherits the default.
      if (template.isDefault) {
        await tx.dashboardTemplate.update({
          where: { id: others[0]!.id },
          data: { isDefault: true },
        });
      }
    });
    return reply.status(204).send();
  });
}

function bucketDto<K>(b: {
  key: K;
  trades: number;
  wins: number;
  losses: number;
  netPnl: { toString(): string };
  winRate: { toString(): string } | null;
}) {
  return {
    key: b.key,
    trades: b.trades,
    wins: b.wins,
    losses: b.losses,
    netPnl: b.netPnl.toString(),
    winRate: s(b.winRate),
  };
}
