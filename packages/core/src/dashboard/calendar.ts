import { money, sumMoney, ZERO, type Money } from '../money.js';
import type { DashboardTrade } from './filters.js';
import { localDate } from '../time.js';

/** One calendar day of closed trades (standard and advanced calendar). */
export interface CalendarDay {
  /** YYYY-MM-DD in the reporting time zone. */
  date: string;
  /** Σ result in the display unit. */
  pnl: Money;
  trades: number;
  wins: number;
  losses: number;
  /** wins ÷ (wins + losses); null if every trade was break-even. */
  winRate: Money | null;
  /** Σ R over trades that have an R-multiple; null if none do. */
  r: Money | null;
}

/**
 * Day buckets by local close date (the same rule as `dailyPnl`), carrying the extra
 * advanced-calendar figures. `trades` are already in the display unit.
 */
export function calendarDays(trades: readonly DashboardTrade[], timeZone: string): CalendarDay[] {
  const days = new Map<string, DashboardTrade[]>();
  for (const t of trades) {
    const date = localDate(t.closedAt, timeZone);
    days.set(date, [...(days.get(date) ?? []), t]);
  }
  return [...days.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, list]) => {
      const wins = list.filter((t) => t.netPnl.gt(0)).length;
      const losses = list.filter((t) => t.netPnl.lt(0)).length;
      const rs = list.flatMap((t) => (t.rMultiple ? [t.rMultiple] : []));
      return {
        date,
        pnl: sumMoney(list.map((t) => t.netPnl)),
        trades: list.length,
        wins,
        losses,
        winRate: wins + losses ? money(String(wins)).dividedBy(wins + losses) : null,
        r: rs.length ? sumMoney(rs) : null,
      };
    });
}

export interface CalendarCell {
  date: string;
  /** Day of the month, 1–31. */
  day: number;
  /** False for the leading/trailing days of neighbouring months. */
  inMonth: boolean;
  stats: CalendarDay | null;
}

export interface CalendarWeek {
  cells: CalendarCell[];
  /** Σ pnl of this week's in-month days. */
  pnl: Money;
  trades: number;
  /** Days in this week (in month) with at least one trade. */
  tradingDays: number;
}

export interface MonthGrid {
  year: number;
  /** 1–12. */
  month: number;
  weeks: CalendarWeek[];
  pnl: Money;
  trades: number;
  tradingDays: number;
}

const ymd = (d: Date) => d.toISOString().slice(0, 10);

/**
 * A month laid out as full weeks for the P&L calendar. `weekStart` 1 = Monday (default),
 * 0 = Sunday. Neighbour-month cells carry no stats so totals never leak across months.
 */
export function monthGrid(
  days: readonly CalendarDay[],
  year: number,
  month: number,
  weekStart: 0 | 1 = 1,
): MonthGrid {
  const byDate = new Map(days.map((d) => [d.date, d]));
  const first = new Date(Date.UTC(year, month - 1, 1));
  const last = new Date(Date.UTC(year, month, 0));
  const lead = (first.getUTCDay() - weekStart + 7) % 7;
  const trail = (weekStart + 6 - last.getUTCDay() + 7) % 7;
  const cellCount = lead + last.getUTCDate() + trail;

  const weeks: CalendarWeek[] = [];
  for (let i = 0; i < cellCount; i += 7) {
    const cells: CalendarCell[] = [];
    for (let j = 0; j < 7; j++) {
      const at = new Date(Date.UTC(year, month - 1, 1 + i + j - lead));
      const inMonth = at.getUTCMonth() === month - 1;
      const date = ymd(at);
      cells.push({
        date,
        day: at.getUTCDate(),
        inMonth,
        stats: inMonth ? (byDate.get(date) ?? null) : null,
      });
    }
    const stats = cells.flatMap((c) => (c.stats ? [c.stats] : []));
    weeks.push({
      cells,
      pnl: sumMoney(stats.map((s) => s.pnl)),
      trades: stats.reduce((n, s) => n + s.trades, 0),
      tradingDays: stats.length,
    });
  }
  return {
    year,
    month,
    weeks,
    pnl: weeks.reduce((s, w) => s.plus(w.pnl), ZERO),
    trades: weeks.reduce((n, w) => n + w.trades, 0),
    tradingDays: weeks.reduce((n, w) => n + w.tradingDays, 0),
  };
}
