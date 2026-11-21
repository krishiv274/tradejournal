import { money, rMultiple, roundTripPnl, type Money } from '@tradejournal/core';
import type { AccountType, AssetClass, PrismaClient } from '@tradejournal/db';
import type { Auth } from '../auth.js';

export const DEMO_EMAIL = 'demo@tradejournal.dev';
export const DEMO_PASSWORD = 'demo-password-123';

/** Deterministic PRNG (mulberry32) so every seed run produces the same journal. */
function rng(seed: number) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    int: (min: number, max: number) => min + Math.floor(next() * (max - min + 1)),
    pick: <T>(items: readonly T[]): T => items[Math.floor(next() * items.length)]!,
    chance: (p: number) => next() < p,
  };
}
type Rng = ReturnType<typeof rng>;

interface Instrument {
  symbol: string;
  assetClass: AssetClass;
  /** Reference price as a decimal string. */
  price: string;
  tick: string;
  multiplier: string;
  qty: readonly string[];
  /** Typical move per trade as a fraction of price. */
  vol: number;
}

interface AccountPlan {
  name: string;
  broker: string;
  currency: string;
  timezone: string;
  exchangeCalendar: string | null;
  type: AccountType;
  initialBalance: string;
  archived: boolean;
  /** Session open, minutes after UTC midnight, and session length in minutes. */
  sessionUtc: [number, number];
  trades: number;
  fees: (turnover: Money, qty: Money) => Money;
  instruments: Instrument[];
}

// Illustrative charges only; the real per-broker/per-exchange fee engine is Phase 2–3.
const atLeast = (v: Money, min: string): Money => (v.lt(min) ? money(min) : v);
const indianCharges = (turnover: Money) => money('40').plus(turnover.times('0.0005'));
const usCommission = (_t: Money, qty: Money) => atLeast(qty.times('0.01'), '2');
const fxCommission = (_t: Money, lots: Money) => lots.times('7');

const PLANS: AccountPlan[] = [
  {
    name: 'Zerodha · Equity & F&O',
    broker: 'Zerodha',
    currency: 'INR',
    timezone: 'Asia/Kolkata',
    exchangeCalendar: 'XNSE',
    type: 'LIVE',
    initialBalance: '500000',
    archived: false,
    sessionUtc: [3 * 60 + 45, 375], // 09:15–15:30 IST
    trades: 70,
    fees: indianCharges,
    instruments: [
      {
        symbol: 'RELIANCE',
        assetClass: 'EQUITY',
        price: '2450',
        tick: '0.05',
        multiplier: '1',
        qty: ['10', '25', '50'],
        vol: 0.008,
      },
      {
        symbol: 'INFY',
        assetClass: 'EQUITY',
        price: '1520',
        tick: '0.05',
        multiplier: '1',
        qty: ['20', '40', '75'],
        vol: 0.009,
      },
      {
        symbol: 'HDFCBANK',
        assetClass: 'EQUITY',
        price: '1650',
        tick: '0.05',
        multiplier: '1',
        qty: ['15', '30', '60'],
        vol: 0.007,
      },
      {
        symbol: 'TCS',
        assetClass: 'EQUITY',
        price: '3900',
        tick: '0.05',
        multiplier: '1',
        qty: ['5', '10', '20'],
        vol: 0.007,
      },
      {
        symbol: 'NIFTY26NOVFUT',
        assetClass: 'FUTURE',
        price: '24500',
        tick: '0.05',
        multiplier: '75',
        qty: ['1', '2'],
        vol: 0.004,
      },
      {
        symbol: 'BANKNIFTY26NOVFUT',
        assetClass: 'FUTURE',
        price: '52000',
        tick: '0.05',
        multiplier: '30',
        qty: ['1', '2'],
        vol: 0.005,
      },
    ],
  },
  {
    name: 'IBKR · US Stocks',
    broker: 'Interactive Brokers',
    currency: 'USD',
    timezone: 'America/New_York',
    exchangeCalendar: 'XNYS',
    type: 'LIVE',
    initialBalance: '25000',
    archived: false,
    sessionUtc: [14 * 60 + 30, 390], // 09:30–16:00 ET (EST)
    trades: 55,
    fees: usCommission,
    instruments: [
      {
        symbol: 'AAPL',
        assetClass: 'EQUITY',
        price: '228',
        tick: '0.01',
        multiplier: '1',
        qty: ['25', '50', '100'],
        vol: 0.01,
      },
      {
        symbol: 'NVDA',
        assetClass: 'EQUITY',
        price: '140',
        tick: '0.01',
        multiplier: '1',
        qty: ['50', '100', '150'],
        vol: 0.018,
      },
      {
        symbol: 'MSFT',
        assetClass: 'EQUITY',
        price: '420',
        tick: '0.01',
        multiplier: '1',
        qty: ['10', '25', '40'],
        vol: 0.009,
      },
      {
        symbol: 'TSLA',
        assetClass: 'EQUITY',
        price: '250',
        tick: '0.01',
        multiplier: '1',
        qty: ['20', '40', '80'],
        vol: 0.022,
      },
      {
        symbol: 'SPY',
        assetClass: 'INDEX',
        price: '590',
        tick: '0.01',
        multiplier: '1',
        qty: ['10', '20', '30'],
        vol: 0.005,
      },
    ],
  },
  {
    name: 'Funded FX Challenge',
    broker: 'MetaTrader 5',
    currency: 'USD',
    timezone: 'Europe/London',
    exchangeCalendar: null,
    type: 'PROP',
    initialBalance: '100000',
    archived: false,
    sessionUtc: [7 * 60, 600], // London + NY overlap
    trades: 35,
    fees: fxCommission,
    instruments: [
      {
        symbol: 'EURUSD',
        assetClass: 'FOREX',
        price: '1.08400',
        tick: '0.00001',
        multiplier: '100000',
        qty: ['0.5', '1', '2'],
        vol: 0.002,
      },
      {
        symbol: 'GBPUSD',
        assetClass: 'FOREX',
        price: '1.27000',
        tick: '0.00001',
        multiplier: '100000',
        qty: ['0.5', '1', '1.5'],
        vol: 0.0025,
      },
      {
        symbol: 'XAUUSD',
        assetClass: 'CFD',
        price: '2650.00',
        tick: '0.01',
        multiplier: '100',
        qty: ['0.1', '0.2', '0.5'],
        vol: 0.004,
      },
    ],
  },
  {
    name: 'Paper · Options practice',
    broker: 'Zerodha',
    currency: 'INR',
    timezone: 'Asia/Kolkata',
    exchangeCalendar: 'XNSE',
    type: 'DEMO',
    initialBalance: '100000',
    archived: true,
    sessionUtc: [3 * 60 + 45, 375],
    trades: 15,
    fees: indianCharges,
    instruments: [
      {
        symbol: 'NIFTY26NOV24500CE',
        assetClass: 'OPTION',
        price: '180',
        tick: '0.05',
        multiplier: '75',
        qty: ['1', '2', '3'],
        vol: 0.12,
      },
      {
        symbol: 'NIFTY26NOV24500PE',
        assetClass: 'OPTION',
        price: '165',
        tick: '0.05',
        multiplier: '75',
        qty: ['1', '2', '3'],
        vol: 0.12,
      },
    ],
  },
];

const TAGS = [
  { name: 'A+ setup', category: 'Setup', color: '#a855f7' },
  { name: 'Breakout', category: 'Setup', color: '#8b5cf6' },
  { name: 'Pullback', category: 'Setup', color: '#6366f1' },
  { name: 'News', category: 'Context', color: '#0ea5e9' },
  { name: 'FOMO', category: 'Mistake', color: '#f43f5e' },
  { name: 'Moved stop', category: 'Mistake', color: '#f97316' },
  { name: 'Patient entry', category: 'Discipline', color: '#22c55e' },
] as const;

const NOTES = [
  'Waited for the retest, clean entry.',
  'Chased the move after the first candle — should have waited.',
  'Took partials at 1R, trailed the rest.',
  'Stopped out on a wick, thesis was still valid.',
  'Sized down after two losses; good discipline.',
  null,
  null,
  null,
];

function roundToTick(value: Money, tick: string): Money {
  const t = money(tick);
  return value.dividedBy(t).toDecimalPlaces(0).times(t);
}

/** Last `count` weekdays ending yesterday (UTC dates). */
function recentWeekdays(count: number, now: Date): Date[] {
  const days: Date[] = [];
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  while (days.length < count) {
    d.setUTCDate(d.getUTCDate() - 1);
    const dow = d.getUTCDay();
    if (dow !== 0 && dow !== 6) days.unshift(new Date(d));
  }
  return days;
}

function buildTrade(r: Rng, plan: AccountPlan, day: Date) {
  const inst = r.pick(plan.instruments);
  const side = r.chance(0.6) ? ('LONG' as const) : ('SHORT' as const);
  const quantity = money(r.pick(inst.qty));
  const drift = 1 + (r.next() - 0.5) * 0.06; // instruments wander ±3% across the period
  const entry = roundToTick(money(inst.price).times(drift.toFixed(6)), inst.tick);

  // ~54% winners; winners run a bit further than losers (positive expectancy).
  const win = r.chance(0.54);
  const magnitude = inst.vol * (0.3 + r.next() * (win ? 1.4 : 1.0));
  const direction = (win ? 1 : -1) * (side === 'LONG' ? 1 : -1);
  const exit = roundToTick(entry.times((1 + direction * magnitude).toFixed(8)), inst.tick);

  const openMinute = plan.sessionUtc[0] + r.int(5, plan.sessionUtc[1] - 60);
  const openedAt = new Date(day.getTime() + openMinute * 60_000 + r.int(0, 59) * 1000);
  const closedAt = new Date(openedAt.getTime() + r.int(3, 55) * 60_000);

  const turnover = entry.plus(exit).times(quantity).times(inst.multiplier);
  const fees = plan.fees(turnover, quantity).toDecimalPlaces(2);
  const { gross, net } = roundTripPnl({
    side,
    quantity,
    entryPrice: entry,
    exitPrice: exit,
    multiplier: inst.multiplier,
    fees,
  });

  // Planned risk ≈ 0.6 × typical move; MAE/MFE bracket the realised result.
  const riskPerUnit = money(inst.price).times((inst.vol * 0.6).toFixed(8));
  const initialRisk = riskPerUnit.times(quantity).times(inst.multiplier).toDecimalPlaces(2);
  const excursion = (f: number) => initialRisk.times(f.toFixed(4));
  const mae = (gross.isNeg() ? gross : money('0'))
    .minus(excursion(r.next() * 0.4))
    .toDecimalPlaces(2);
  const mfe = (gross.isPos() ? gross : money('0'))
    .plus(excursion(r.next() * 0.6))
    .toDecimalPlaces(2);

  return {
    inst,
    side,
    quantity,
    entry,
    exit,
    openedAt,
    closedAt,
    fees,
    gross,
    net,
    initialRisk,
    r: rMultiple(net, initialRisk)?.toDecimalPlaces(4) ?? null,
    mae,
    mfe,
  };
}

export interface SeedResult {
  userId: string;
  accounts: number;
  trades: number;
}

/**
 * Creates (or recreates) the demo user with four accounts, ~175 trades and their
 * executions, tags, two strategies, journal entries and a prop evaluation.
 */
export async function seedDemo(
  prisma: PrismaClient,
  auth: Auth,
  opts: { now?: Date; email?: string } = {},
): Promise<SeedResult> {
  const now = opts.now ?? new Date();
  const email = opts.email ?? DEMO_EMAIL;
  const r = rng(20261121);

  await prisma.user.deleteMany({ where: { email } });
  const { user } = await auth.api.signUpEmail({
    body: { email, password: DEMO_PASSWORD, name: 'Demo Trader' },
  });
  const userId = user.id;
  await prisma.user.update({
    where: { id: userId },
    data: {
      timezone: 'Asia/Kolkata',
      currency: 'INR',
      defaultPnlMethod: 'FIFO',
      theme: 'DARK',
      emailVerified: true,
    },
  });

  const tags = await Promise.all(TAGS.map((t) => prisma.tag.create({ data: { userId, ...t } })));

  const orb = await prisma.strategy.create({
    data: {
      userId,
      name: 'Opening Range Breakout',
      description: 'Trade the break of the first 15-minute range with volume confirmation.',
      color: '#a855f7',
      ruleGroups: {
        create: [
          {
            name: 'Entry',
            position: 0,
            rules: {
              create: [
                { text: 'Range defined by first 15 minutes', position: 0 },
                { text: 'Breakout candle closes outside the range', position: 1 },
                { text: 'Volume above 20-period average', position: 2 },
              ],
            },
          },
          {
            name: 'Risk',
            position: 1,
            rules: {
              create: [
                { text: 'Stop at the opposite side of the range', position: 0 },
                { text: 'Risk ≤ 1% of account', position: 1 },
              ],
            },
          },
        ],
      },
    },
  });
  const vwap = await prisma.strategy.create({
    data: {
      userId,
      name: 'VWAP Pullback',
      description: 'Join the trend on a pullback to VWAP after a higher high.',
      color: '#6366f1',
    },
  });

  const days = recentWeekdays(45, now);
  let tradeCount = 0;

  for (const plan of PLANS) {
    const account = await prisma.account.create({
      data: {
        userId,
        name: plan.name,
        broker: plan.broker,
        currency: plan.currency,
        timezone: plan.timezone,
        exchangeCalendar: plan.exchangeCalendar,
        type: plan.type,
        initialBalance: plan.initialBalance,
        archivedAt: plan.archived ? new Date(now.getTime() - 7 * 86_400_000) : null,
      },
    });

    if (plan.type === 'PROP') {
      await prisma.propFirmAccount.create({
        data: {
          userId,
          accountId: account.id,
          firm: 'Example Prop Co.',
          evaluations: {
            create: {
              stage: 'Phase 1',
              profitTarget: '8000',
              maxDailyLoss: '5000',
              maxDrawdown: '10000',
              startedAt: days[0]!,
            },
          },
        },
      });
    }

    for (let i = 0; i < plan.trades; i++) {
      const day = days[Math.floor((i / plan.trades) * days.length)]!;
      const t = buildTrade(r, plan, day);
      const tagIds = tags.filter(() => r.chance(0.18)).map((tag) => tag.id);
      const strategyId = r.chance(0.35) ? orb.id : r.chance(0.4) ? vwap.id : null;
      const ref = `seed-${account.id}-${i}`;
      await prisma.trade.create({
        data: {
          userId,
          accountId: account.id,
          strategyId,
          symbol: t.inst.symbol,
          assetClass: t.inst.assetClass,
          side: t.side,
          multiplier: t.inst.multiplier,
          openedAt: t.openedAt,
          closedAt: t.closedAt,
          quantity: t.quantity.toString(),
          avgEntry: t.entry.toString(),
          avgExit: t.exit.toString(),
          fees: t.fees.toString(),
          grossPnl: t.gross.toString(),
          netPnl: t.net.toString(),
          initialRisk: t.initialRisk.toString(),
          rMultiple: t.r?.toString() ?? null,
          mae: t.mae.toString(),
          mfe: t.mfe.toString(),
          rating: r.chance(0.7) ? r.int(1, 5) : null,
          notes: r.pick(NOTES),
          executions: {
            createMany: {
              data: [
                {
                  userId,
                  accountId: account.id,
                  symbol: t.inst.symbol,
                  assetClass: t.inst.assetClass,
                  side: t.side === 'LONG' ? 'BUY' : 'SELL',
                  quantity: t.quantity.toString(),
                  price: t.entry.toString(),
                  fees: t.fees.dividedBy(2).toDecimalPlaces(2).toString(),
                  executedAt: t.openedAt,
                  externalId: `${ref}-in`,
                },
                {
                  userId,
                  accountId: account.id,
                  symbol: t.inst.symbol,
                  assetClass: t.inst.assetClass,
                  side: t.side === 'LONG' ? 'SELL' : 'BUY',
                  quantity: t.quantity.toString(),
                  price: t.exit.toString(),
                  fees: t.fees.minus(t.fees.dividedBy(2).toDecimalPlaces(2)).toString(),
                  executedAt: t.closedAt,
                  externalId: `${ref}-out`,
                },
              ],
            },
          },
          tags: { create: tagIds.map((tagId) => ({ tagId })) },
        },
      });
      tradeCount++;
    }

    // One position still open on each active live account.
    if (plan.type === 'LIVE') {
      const inst = plan.instruments[0]!;
      const openedAt = new Date(days.at(-1)!.getTime() + (plan.sessionUtc[0] + 30) * 60_000);
      await prisma.trade.create({
        data: {
          userId,
          accountId: account.id,
          symbol: inst.symbol,
          assetClass: inst.assetClass,
          side: 'LONG',
          multiplier: inst.multiplier,
          openedAt,
          quantity: inst.qty[0]!,
          avgEntry: inst.price,
          isOpen: true,
          executions: {
            createMany: {
              data: [
                {
                  userId,
                  accountId: account.id,
                  symbol: inst.symbol,
                  assetClass: inst.assetClass,
                  side: 'BUY',
                  quantity: inst.qty[0]!,
                  price: inst.price,
                  executedAt: openedAt,
                  externalId: `seed-${account.id}-open`,
                },
              ],
            },
          },
        },
      });
      tradeCount++;
    }
  }

  const moods = [2, 3, 4, 4, 5, 3];
  for (const day of days.slice(-8)) {
    await prisma.dailyJournal.create({
      data: {
        userId,
        date: day,
        mood: r.pick(moods),
        content: { type: 'doc', text: 'Pre-market plan: respect the opening range, max 3 trades.' },
      },
    });
  }

  await prisma.progressRule.createMany({
    data: [
      { userId, name: 'Journal every trading day' },
      { userId, name: 'Max 3 trades per day' },
      { userId, name: 'No trading in the first 5 minutes' },
    ],
  });

  return { userId, accounts: PLANS.length, trades: tradeCount };
}
