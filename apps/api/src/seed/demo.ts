import {
  indianCharges,
  money,
  perUnitCommission,
  rMultiple,
  roundTo,
  sumMoney,
  ZERO,
  type IndianSegment,
  type Money,
} from '@tradejournal/core';
import type { AccountType, AssetClass, Prisma, PrismaClient } from '@tradejournal/db';
import type { Auth } from '../auth.js';
import { rebuildAccountTrades } from '../services/trade-builder.js';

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
  price: string;
  tick: string;
  multiplier: string;
  qty: readonly string[];
  /** Typical move per trade as a fraction of price. */
  vol: number;
  /** Indian segment → charges come from the core charges engine. */
  segment?: IndianSegment;
}

type FeeModel = 'INDIA' | 'US_PER_SHARE' | 'FX_PER_LOT';

interface AccountPlan {
  name: string;
  broker: string;
  currency: string;
  timezone: string;
  exchangeCalendar: string | null;
  type: AccountType;
  initialBalance: string;
  archived: boolean;
  /** Session open (minutes after UTC midnight) and length in minutes. */
  sessionUtc: [number, number];
  trades: number;
  fees: FeeModel;
  /** Chance a trade ends with a single fill that flips the position. */
  flipChance: number;
  openPosition: boolean;
  instruments: Instrument[];
}

const eq = (symbol: string, price: string, qty: string[], vol: number): Instrument => ({
  symbol,
  assetClass: 'EQUITY',
  price,
  tick: '0.05',
  multiplier: '1',
  qty,
  vol,
  segment: 'EQUITY_INTRADAY',
});
const us = (
  symbol: string,
  price: string,
  qty: string[],
  vol: number,
  cls: AssetClass = 'EQUITY',
): Instrument => ({
  symbol,
  assetClass: cls,
  price,
  tick: '0.01',
  multiplier: '1',
  qty,
  vol,
});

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
    fees: 'INDIA',
    flipChance: 0.06,
    openPosition: true,
    instruments: [
      eq('RELIANCE', '2450', ['10', '25', '50'], 0.008),
      eq('INFY', '1520', ['20', '40', '76'], 0.009),
      eq('HDFCBANK', '1650', ['15', '30', '60'], 0.007),
      eq('TCS', '3900', ['6', '10', '20'], 0.007),
      {
        symbol: 'NIFTY26NOVFUT',
        assetClass: 'FUTURE',
        price: '24500',
        tick: '0.05',
        multiplier: '75',
        qty: ['1', '2'],
        vol: 0.004,
        segment: 'FUTURES',
      },
      {
        symbol: 'BANKNIFTY26NOVFUT',
        assetClass: 'FUTURE',
        price: '52000',
        tick: '0.05',
        multiplier: '30',
        qty: ['1', '2'],
        vol: 0.005,
        segment: 'FUTURES',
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
    fees: 'US_PER_SHARE',
    flipChance: 0.04,
    openPosition: true,
    instruments: [
      us('AAPL', '228', ['26', '50', '100'], 0.01),
      us('NVDA', '140', ['50', '100', '150'], 0.018),
      us('MSFT', '420', ['10', '24', '40'], 0.009),
      us('TSLA', '250', ['20', '40', '80'], 0.022),
      us('SPY', '590', ['10', '20', '30'], 0.005, 'INDEX'),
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
    fees: 'FX_PER_LOT',
    flipChance: 0,
    openPosition: false,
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
    trades: 12,
    fees: 'INDIA',
    flipChance: 0,
    openPosition: false,
    instruments: [
      {
        symbol: 'NIFTY26NOV24500CE',
        assetClass: 'OPTION',
        price: '180',
        tick: '0.05',
        multiplier: '75',
        qty: ['1', '2'],
        vol: 0.12,
        segment: 'OPTIONS',
      },
      {
        symbol: 'NIFTY26NOV24500PE',
        assetClass: 'OPTION',
        price: '165',
        tick: '0.05',
        multiplier: '75',
        qty: ['1', '2'],
        vol: 0.12,
        segment: 'OPTIONS',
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

const roundToTick = (v: Money, tick: string) => v.dividedBy(tick).toDecimalPlaces(0).times(tick);
const isWhole = (q: Money) => q.isInteger() && q.gte(2);
const MIN = 60_000;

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

interface Fill {
  side: 'BUY' | 'SELL';
  quantity: Money;
  price: Money;
  at: Date;
  fees: Money;
}

interface TradePlan {
  inst: Instrument;
  fills: Fill[];
  /** Planned risk in money, for R-multiples and MAE/MFE. */
  risk: Money;
}

/** Fees per fill. Indian charges are computed for the round trip, then split by value. */
function applyFees(plan: AccountPlan, inst: Instrument, fills: Fill[]): void {
  const value = (f: Fill) => f.quantity.times(f.price).times(inst.multiplier);
  if (plan.fees === 'US_PER_SHARE') {
    for (const f of fills)
      f.fees = perUnitCommission({ quantity: f.quantity, rate: '0.005', min: '1' });
    return;
  }
  if (plan.fees === 'FX_PER_LOT') {
    for (const f of fills) f.fees = roundTo(f.quantity.times('3.5'), 2);
    return;
  }
  const buy = sumMoney(fills.filter((f) => f.side === 'BUY').map(value));
  const sell = sumMoney(fills.filter((f) => f.side === 'SELL').map(value));
  const total = indianCharges({ segment: inst.segment!, buyValue: buy, sellValue: sell }).total;
  const turnover = buy.plus(sell);
  let allocated: Money = ZERO;
  fills.forEach((f, i) => {
    f.fees =
      i === fills.length - 1
        ? total.minus(allocated)
        : roundTo(total.times(value(f)).dividedBy(turnover), 2);
    allocated = allocated.plus(f.fees);
  });
}

/** One round trip: optional scale-in, optional partial exit. */
function planTrade(r: Rng, plan: AccountPlan, inst: Instrument, start: Date): TradePlan {
  const long = r.chance(0.6);
  const [open, close] = long ? (['BUY', 'SELL'] as const) : (['SELL', 'BUY'] as const);
  const qty = money(r.pick(inst.qty));
  const drift = (1 + (r.next() - 0.5) * 0.06).toFixed(6);
  const entry = roundToTick(money(inst.price).times(drift), inst.tick);
  const dir = long ? 1 : -1;
  const move = (f: number) => roundToTick(entry.times((1 + dir * f).toFixed(8)), inst.tick);

  const win = r.chance(0.54);
  const magnitude = inst.vol * (0.3 + r.next() * (win ? 1.4 : 1.0));
  const exit = move(win ? magnitude : -magnitude);

  const fills: Fill[] = [];
  let t = start.getTime();
  if (isWhole(qty) && r.chance(0.3)) {
    const first = qty.dividedBy(2).floor();
    fills.push({ side: open, quantity: first, price: entry, at: new Date(t), fees: ZERO });
    t += r.int(2, 8) * MIN;
    fills.push({
      side: open,
      quantity: qty.minus(first),
      price: move(-inst.vol * 0.15),
      at: new Date(t),
      fees: ZERO,
    });
  } else {
    fills.push({ side: open, quantity: qty, price: entry, at: new Date(t), fees: ZERO });
  }
  t += r.int(3, 40) * MIN;
  if (isWhole(qty) && r.chance(0.35)) {
    const partial = qty.dividedBy(2).floor();
    fills.push({
      side: close,
      quantity: partial,
      price: move(inst.vol * 0.4),
      at: new Date(t),
      fees: ZERO,
    });
    t += r.int(3, 30) * MIN;
    fills.push({
      side: close,
      quantity: qty.minus(partial),
      price: exit,
      at: new Date(t),
      fees: ZERO,
    });
  } else {
    fills.push({ side: close, quantity: qty, price: exit, at: new Date(t), fees: ZERO });
  }
  applyFees(plan, inst, fills);

  const risk = roundTo(
    money(inst.price)
      .times((inst.vol * 0.6).toFixed(8))
      .times(qty)
      .times(inst.multiplier),
    2,
  );
  return { inst, fills, risk };
}

/**
 * A flip: the last exit of trade A and the entry of trade B are one fill, so it
 * closes A and opens B in the other direction in a single execution.
 */
function mergeFlip(a: TradePlan, b: TradePlan): Fill[] {
  const exit = a.fills.at(-1)!;
  const [entry, ...rest] = b.fills;
  const merged: Fill = {
    side: exit.side,
    quantity: exit.quantity.plus(entry!.quantity),
    price: exit.price,
    at: exit.at,
    fees: exit.fees.plus(entry!.fees),
  };
  return [...a.fills.slice(0, -1), merged, ...rest];
}

export interface SeedResult {
  userId: string;
  accounts: number;
  trades: number;
  executions: number;
}

/**
 * Creates (or recreates) the demo user: four accounts whose executions — scale-ins,
 * partial exits, flips, a multi-leg options spread and an open position — are built
 * into trades by the core engine, then annotated with tags, strategies and notes.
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
  let executionCount = 0;

  for (const [planIndex, plan] of PLANS.entries()) {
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

    const rows: Prisma.ExecutionCreateManyInput[] = [];
    const riskByFirstId = new Map<string, Money>();
    const lastExit = new Map<string, number>();
    const add = (inst: Instrument, fills: Fill[], risk: Money, legGroup: string | null = null) => {
      fills.forEach((f, i) => {
        const id = `${account.id}-x${rows.length}`;
        if (i === 0) riskByFirstId.set(id, risk);
        rows.push({
          id,
          userId,
          accountId: account.id,
          symbol: inst.symbol,
          assetClass: inst.assetClass,
          side: f.side,
          quantity: f.quantity.toString(),
          price: f.price.toString(),
          fees: f.fees.toString(),
          executedAt: f.at,
          multiplier: inst.multiplier,
          legGroup,
          externalId: `seed-${planIndex}-${rows.length}`,
        });
      });
      lastExit.set(inst.symbol, fills.at(-1)!.at.getTime());
    };
    /** Session start time on the given day, never before this symbol's last exit. */
    const startFor = (inst: Instrument, day: Date) => {
      const proposed =
        day.getTime() + (plan.sessionUtc[0] + r.int(5, plan.sessionUtc[1] - 90)) * MIN;
      return new Date(Math.max(proposed, (lastExit.get(inst.symbol) ?? 0) + MIN));
    };

    for (let i = 0; i < plan.trades; i++) {
      const day = days[Math.floor((i / plan.trades) * days.length)]!;
      const inst = r.pick(plan.instruments);
      const a = planTrade(r, plan, inst, startFor(inst, day));
      if (r.chance(plan.flipChance)) {
        // Second leg starts at A's exit, in the other direction.
        const exitFill = a.fills.at(-1)!;
        let b = planTrade(r, plan, inst, exitFill.at);
        while (b.fills[0]!.side !== exitFill.side) b = planTrade(r, plan, inst, exitFill.at);
        b.fills[0]!.price = exitFill.price;
        add(inst, mergeFlip(a, b), a.risk);
        riskByFirstId.set(`${account.id}-x${rows.length - b.fills.length}`, b.risk);
        i++;
      } else {
        add(inst, a.fills, a.risk);
      }
    }

    // Multi-leg: bull call spreads on the paper options account.
    if (plan.instruments[0]!.assetClass === 'OPTION') {
      for (let s = 0; s < 3; s++) {
        const day = days[days.length - 12 + s * 3]!;
        const t0 = day.getTime() + (plan.sessionUtc[0] + 30) * MIN;
        const leg = (symbol: string, price: string): Instrument => ({
          symbol,
          assetClass: 'OPTION',
          price,
          tick: '0.05',
          multiplier: '75',
          qty: ['1'],
          vol: 0.1,
          segment: 'OPTIONS',
        });
        const lower = leg('NIFTY26NOV24400CE', '210');
        const upper = leg('NIFTY26NOV24600CE', '120');
        const gain = (r.next() - 0.4) * 60;
        const longLeg: Fill[] = [
          { side: 'BUY', quantity: money('1'), price: money('210'), at: new Date(t0), fees: ZERO },
          {
            side: 'SELL',
            quantity: money('1'),
            price: roundToTick(money((210 + gain).toFixed(2)), '0.05'),
            at: new Date(t0 + 50 * MIN),
            fees: ZERO,
          },
        ];
        const shortLeg: Fill[] = [
          { side: 'SELL', quantity: money('1'), price: money('120'), at: new Date(t0), fees: ZERO },
          {
            side: 'BUY',
            quantity: money('1'),
            price: roundToTick(money((120 + gain * 0.5).toFixed(2)), '0.05'),
            at: new Date(t0 + 55 * MIN),
            fees: ZERO,
          },
        ];
        applyFees(plan, lower, longLeg);
        applyFees(plan, upper, shortLeg);
        add(lower, longLeg, money('2000'), `spread-${s}`);
        add(upper, shortLeg, money('2000'), `spread-${s}`);
      }
    }

    // One position still open on each live account.
    if (plan.openPosition) {
      const inst = plan.instruments[0]!;
      const at = new Date(
        Math.max(
          days.at(-1)!.getTime() + (plan.sessionUtc[0] + 30) * MIN,
          (lastExit.get(inst.symbol) ?? 0) + MIN,
        ),
      );
      const fills: Fill[] = [
        { side: 'BUY', quantity: money(inst.qty[0]!), price: money(inst.price), at, fees: ZERO },
      ];
      applyFees(plan, inst, fills);
      add(inst, fills, money('0'));
    }

    await prisma.execution.createMany({ data: rows });
    executionCount += rows.length;
    const built = await rebuildAccountTrades(prisma, { userId, accountId: account.id });
    tradeCount += built.trades;

    // Journal annotations on the engine-built trades.
    const trades = await prisma.trade.findMany({
      where: { accountId: account.id },
      select: { id: true, firstExecutionId: true, netPnl: true, grossPnl: true, isOpen: true },
    });
    for (const t of trades) {
      const risk = riskByFirstId.get(t.firstExecutionId!) ?? ZERO;
      const net = money(t.netPnl!.toString());
      const gross = money(t.grossPnl!.toString());
      const hasRisk = risk.gt(0) && !t.isOpen;
      await prisma.trade.update({
        where: { id: t.id },
        data: {
          strategyId: r.chance(0.35) ? orb.id : r.chance(0.4) ? vwap.id : null,
          rating: r.chance(0.7) ? r.int(1, 5) : null,
          notes: r.pick(NOTES),
          initialRisk: hasRisk ? risk.toString() : null,
          rMultiple: hasRisk ? rMultiple(net, risk)!.toDecimalPlaces(4).toString() : null,
          mae: t.isOpen
            ? null
            : roundTo(
                (gross.isNeg() ? gross : ZERO).minus(risk.times(r.next().toFixed(4)).times('0.4')),
                2,
              ).toString(),
          mfe: t.isOpen
            ? null
            : roundTo(
                (gross.isPos() ? gross : ZERO).plus(risk.times(r.next().toFixed(4)).times('0.6')),
                2,
              ).toString(),
          tags: { create: tags.filter(() => r.chance(0.18)).map((tag) => ({ tagId: tag.id })) },
        },
      });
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

  return { userId, accounts: PLANS.length, trades: tradeCount, executions: executionCount };
}
