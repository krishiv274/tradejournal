import { executionSchema } from '@tradejournal/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { as, createHarness, signUp, type Harness, type TestUser } from '../test/harness.js';

let h: Harness;
let alice: TestUser;
let bob: TestUser;

beforeAll(async () => {
  h = await createHarness();
  alice = await signUp(h.app, 'exec-alice');
  bob = await signUp(h.app, 'exec-bob');
});
afterAll(async () => {
  await h.close();
});

async function account(user: TestUser) {
  return (await as(h.app, user).post('/api/accounts', { name: 'Manual', currency: 'USD' })).json<{
    id: string;
  }>().id;
}

describe('manual trade entry', () => {
  it('creates entry and exit fills and a closed trade', async () => {
    const accountId = await account(alice);
    const res = await as(h.app, alice).post(`/api/accounts/${accountId}/trades/manual`, {
      symbol: 'aapl',
      side: 'LONG',
      quantity: '100',
      entryPrice: '187.40',
      entryAt: '2026-11-20T14:35:00Z',
      exitPrice: '186.95',
      exitAt: '2026-11-20T15:10:00Z',
      fees: '1.01',
    });
    expect(res.statusCode).toBe(201);
    const trade = await h.prisma.trade.findFirstOrThrow({ where: { accountId } });
    expect(trade).toMatchObject({ symbol: 'AAPL', side: 'LONG', isOpen: false });
    expect(trade.netPnl!.toString()).toBe('-46.01');
    const fills = await h.prisma.execution.findMany({
      where: { accountId },
      orderBy: { executedAt: 'asc' },
    });
    expect(fills.map((f) => [f.side, f.fees.toString(), f.source])).toEqual([
      ['BUY', '0.505', 'MANUAL'],
      ['SELL', '0.505', 'MANUAL'],
    ]);
  });

  it('records an open short when there is no exit', async () => {
    const accountId = await account(alice);
    await as(h.app, alice).post(`/api/accounts/${accountId}/trades/manual`, {
      symbol: 'ESZ6',
      side: 'SHORT',
      quantity: '1',
      entryPrice: '6010',
      entryAt: '2026-11-20T15:00:00Z',
      multiplier: '50',
      assetClass: 'FUTURE',
    });
    const trade = await h.prisma.trade.findFirstOrThrow({ where: { accountId } });
    expect(trade).toMatchObject({ side: 'SHORT', isOpen: true, assetClass: 'FUTURE' });
    expect(trade.multiplier.toString()).toBe('50');
  });

  it('validates the trade', async () => {
    const accountId = await account(alice);
    const api = as(h.app, alice);
    const base = {
      symbol: 'X',
      side: 'LONG',
      quantity: '1',
      entryPrice: '10',
      entryAt: '2026-11-20T15:00:00Z',
    };
    const late = await api.post(`/api/accounts/${accountId}/trades/manual`, {
      ...base,
      exitPrice: '11',
      exitAt: '2026-11-20T14:00:00Z',
    });
    expect(late.statusCode).toBe(400);
    expect(late.json<{ issues: { path: string }[] }>().issues[0]!.path).toBe('exitAt');
    const half = await api.post(`/api/accounts/${accountId}/trades/manual`, {
      ...base,
      exitPrice: '11',
    });
    expect(half.statusCode).toBe(400);
    const zero = await api.post(`/api/accounts/${accountId}/trades/manual`, {
      ...base,
      quantity: '0',
    });
    expect(zero.statusCode).toBe(400);
  });
});

describe('editing executions', () => {
  it('add, edit and delete single fills; trades follow', async () => {
    const accountId = await account(alice);
    const api = as(h.app, alice);
    const buy = executionSchema.parse(
      (
        await api.post(`/api/accounts/${accountId}/executions`, {
          symbol: 'MSFT',
          side: 'BUY',
          quantity: '10',
          price: '420',
          executedAt: '2026-11-20T15:00:00Z',
        })
      ).json(),
    );
    const sell = executionSchema.parse(
      (
        await api.post(`/api/accounts/${accountId}/executions`, {
          symbol: 'MSFT',
          side: 'SELL',
          quantity: '10',
          price: '425',
          fees: '2',
          executedAt: '2026-11-20T16:00:00Z',
        })
      ).json(),
    );
    let trade = await h.prisma.trade.findFirstOrThrow({ where: { accountId } });
    expect(trade.netPnl!.toString()).toBe('48');

    const edited = await api.patch(`/api/executions/${sell.id}`, { price: '430' });
    expect(edited.json()).toMatchObject({ price: '430' });
    trade = await h.prisma.trade.findFirstOrThrow({ where: { accountId } });
    expect(trade.netPnl!.toString()).toBe('98');

    expect((await api.del(`/api/executions/${sell.id}`)).statusCode).toBe(204);
    trade = await h.prisma.trade.findFirstOrThrow({ where: { accountId } });
    expect(trade.isOpen).toBe(true);

    const list = (await api.get(`/api/accounts/${accountId}/executions`)).json<{ id: string }[]>();
    expect(list.map((e) => e.id)).toEqual([buy.id]);
  });

  it('lists newest first with paging and symbol filter', async () => {
    const accountId = await account(alice);
    const api = as(h.app, alice);
    for (const [i, symbol] of ['A', 'B', 'A'].entries()) {
      await api.post(`/api/accounts/${accountId}/executions`, {
        symbol,
        side: 'BUY',
        quantity: '1',
        price: '1',
        executedAt: `2026-11-20T1${i}:00:00Z`,
      });
    }
    const page = (await api.get(`/api/accounts/${accountId}/executions?limit=2`)).json<
      { executedAt: string }[]
    >();
    expect(page.map((e) => e.executedAt)).toEqual([
      '2026-11-20T12:00:00.000Z',
      '2026-11-20T11:00:00.000Z',
    ]);
    const older = (
      await api.get(`/api/accounts/${accountId}/executions?before=2026-11-20T11:00:00.000Z`)
    ).json<unknown[]>();
    expect(older).toHaveLength(1);
    const onlyA = (await api.get(`/api/accounts/${accountId}/executions?symbol=a`)).json<
      unknown[]
    >();
    expect(onlyA).toHaveLength(2);
  });

  it("cannot touch another user's executions or account", async () => {
    const accountId = await account(alice);
    const exec = executionSchema.parse(
      (
        await as(h.app, alice).post(`/api/accounts/${accountId}/executions`, {
          symbol: 'X',
          side: 'BUY',
          quantity: '1',
          price: '1',
          executedAt: '2026-11-20T10:00:00Z',
        })
      ).json(),
    );
    const api = as(h.app, bob);
    expect((await api.get(`/api/accounts/${accountId}/executions`)).statusCode).toBe(404);
    expect((await api.patch(`/api/executions/${exec.id}`, { price: '2' })).statusCode).toBe(404);
    expect((await api.del(`/api/executions/${exec.id}`)).statusCode).toBe(404);
    expect(
      (
        await api.post(`/api/accounts/${accountId}/trades/manual`, {
          symbol: 'X',
          side: 'LONG',
          quantity: '1',
          entryPrice: '1',
          entryAt: '2026-11-20T10:00:00Z',
        })
      ).statusCode,
    ).toBe(404);
    expect(
      (await h.prisma.execution.findUniqueOrThrow({ where: { id: exec.id } })).price.toString(),
    ).toBe('1');
  });
});
