import { describe, expect, it } from 'vitest';
import {
  byDayOfWeek,
  byDuration,
  byHourOfDay,
  durationLabel,
  histogram,
  pnlDistribution,
  rDistribution,
} from './buckets.js';
import { money } from './money.js';
import { dailyPnl, type TradeOutcome } from './series.js';
import { localDate, localParts } from './time.js';

const at = (iso: string) => new Date(iso);

describe('localParts — DST and offset edge cases', () => {
  it('New York spring-forward: 01:59 EST is followed by 03:00 EDT', () => {
    expect(localParts(at('2026-03-08T06:59:00Z'), 'America/New_York')).toMatchObject({
      date: '2026-03-08',
      hour: 1,
      minute: 59,
    });
    expect(localParts(at('2026-03-08T07:00:00Z'), 'America/New_York')).toMatchObject({
      hour: 3,
      minute: 0,
    });
  });

  it('New York fall-back: 01:30 happens twice on the same local date', () => {
    const edt = localParts(at('2026-11-01T05:30:00Z'), 'America/New_York');
    const est = localParts(at('2026-11-01T06:30:00Z'), 'America/New_York');
    expect(edt).toEqual(est);
    expect(edt).toMatchObject({ date: '2026-11-01', hour: 1, minute: 30, weekday: 7 });
  });

  it('a late-evening US close belongs to the local day, not the UTC day', () => {
    expect(localDate(at('2026-11-02T04:59:00Z'), 'America/New_York')).toBe('2026-11-01');
    expect(localDate(at('2026-11-02T04:59:00Z'), 'UTC')).toBe('2026-11-02');
  });

  it('Kolkata (+05:30, no DST) rolls over at 18:30 UTC', () => {
    expect(localParts(at('2026-11-20T18:29:00Z'), 'Asia/Kolkata')).toMatchObject({
      date: '2026-11-20',
      hour: 23,
      minute: 59,
      weekday: 5,
    });
    expect(localParts(at('2026-11-20T18:30:00Z'), 'Asia/Kolkata')).toMatchObject({
      date: '2026-11-21',
      hour: 0,
      weekday: 6,
    });
  });

  it('reports midnight as hour 0, not 24', () => {
    expect(localParts(at('2026-11-21T00:00:00Z'), 'UTC').hour).toBe(0);
  });

  it('throws on an unknown zone', () => {
    expect(() => localParts(new Date(), 'Mars/Base')).toThrow(RangeError);
  });
});

function trade(net: string, openIso: string, holdMin: number, r?: string): TradeOutcome {
  const openedAt = at(openIso);
  return {
    netPnl: money(net),
    openedAt,
    closedAt: new Date(openedAt.getTime() + holdMin * 60_000),
    rMultiple: r ? money(r) : null,
  };
}

describe('daily P&L across DST', () => {
  it('buckets two closes 25 hours apart in fall-back week by New York date', () => {
    const days = dailyPnl(
      [trade('10', '2026-10-31T19:00:00Z', 30), trade('-4', '2026-11-01T20:00:00Z', 30)],
      'America/New_York',
    );
    expect(days.map((d) => d.date)).toEqual(['2026-10-31', '2026-11-01']);
  });
});

describe('time buckets (METRICS worked example)', () => {
  // NSE session trades, opened in IST.
  const trades = [
    trade('100', '2026-11-16T03:50:00Z', 4, '1'), // Mon 09:20 IST
    trade('-40', '2026-11-16T04:10:00Z', 20, '-0.4'), // Mon 09:40 IST
    trade('60', '2026-11-17T08:40:00Z', 90, '0.6'), // Tue 14:10 IST
    trade('0', '2026-11-17T03:46:00Z', 0.5), // Tue 09:16 IST
  ];

  it('hour of day in the account time zone', () => {
    expect(
      byHourOfDay(trades, 'Asia/Kolkata').map((b) => [b.key, b.trades, b.netPnl.toString()]),
    ).toEqual([
      [9, 3, '60'],
      [14, 1, '60'],
    ]);
  });

  it('day of week, with win rate excluding break-even', () => {
    const days = byDayOfWeek(trades, 'Asia/Kolkata');
    expect(days.map((d) => d.key)).toEqual([1, 2]);
    expect(days[0]!.winRate!.toString()).toBe('0.5');
    expect(days[1]!.winRate!.toString()).toBe('1');
  });

  it('holding-time buckets', () => {
    expect(byDuration(trades).map((b) => [b.key, b.trades])).toEqual([
      ['< 1m', 1],
      ['1–5m', 1],
      ['15–60m', 1],
      ['1–4h', 1],
    ]);
    expect(durationLabel(5 * 60_000)).toBe('5–15m');
    expect(durationLabel(4 * 3_600_000)).toBe('4h–1d');
    expect(durationLabel(2 * 86_400_000)).toBe('1d+');
  });

  it('bucket win rate is null when every trade is break-even', () => {
    expect(byHourOfDay([trades[3]!], 'UTC')[0]!.winRate).toBeNull();
  });
});

describe('distributions (METRICS worked example)', () => {
  it('P&L histogram with ₹50 bins, negatives floor downward', () => {
    const bins = pnlDistribution(
      [
        trade('100', '2026-11-16T03:50:00Z', 1),
        trade('-40', '2026-11-16T03:50:00Z', 1),
        trade('60', '2026-11-16T03:50:00Z', 1),
        trade('0', '2026-11-16T03:50:00Z', 1),
      ],
      '50',
    );
    expect(bins.map((b) => [b.from.toString(), b.to.toString(), b.count])).toEqual([
      ['-50', '0', 1],
      ['0', '50', 1],
      ['50', '100', 1],
      ['100', '150', 1],
    ]);
  });

  it('R histogram defaults to 0.5R bins and skips trades without R', () => {
    const bins = rDistribution([
      trade('1', '2026-11-16T03:50:00Z', 1, '1.2'),
      trade('1', '2026-11-16T03:50:00Z', 1, '1.4'),
      trade('1', '2026-11-16T03:50:00Z', 1, '-0.4'),
      trade('1', '2026-11-16T03:50:00Z', 1),
    ]);
    expect(bins.map((b) => [b.from.toString(), b.count])).toEqual([
      ['-0.5', 1],
      ['1', 2],
    ]);
  });

  it('rejects a non-positive width', () => {
    expect(() => histogram([money('1')], '0')).toThrow(/width/);
  });
});
