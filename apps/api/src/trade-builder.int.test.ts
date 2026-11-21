import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { as, createHarness, signUp, type Harness, type TestUser } from '../test/harness.js';

let h: Harness;
let alice: TestUser;
let bob: TestUser;

beforeAll(async () => {
  h = await createHarness();
  alice = await signUp(h.app, 'builder-alice');
  bob = await signUp(h.app, 'builder-bob');
});
afterAll(async () => {
  await h.close();
});

async function accountWith(
  user: TestUser,
  fills: [side: 'BUY' | 'SELL', qty: string, price: string, fees: string][],
) {
  const account = (
    await as(h.app, user).post('/api/accounts', { name: 'Engine', currency: 'INR' })
  ).json<{
    id: string;
  }>();
  await h.prisma.execution.createMany({
    data: fills.map(([side, quantity, price, fees], i) => ({
      userId: user.id,
      accountId: account.id,
      symbol: 'INFY',
      side,
      quantity,
      price,
      fees,
      executedAt: new Date(Date.UTC(2026, 10, 2, 4, i)),
      externalId: `t-${i}`,
    })),
  });
  return account.id;
}

// METRICS › Trade aggregation, worked example 1.
const SCALE_IN_OUT: [side: 'BUY' | 'SELL', qty: string, price: string, fees: string][] = [
  ['BUY', '100', '10', '1'],
  ['BUY', '100', '12', '1'],
  ['SELL', '150', '13', '1.5'],
  ['SELL', '50', '11', '0.5'],
];

describe('trade rebuild', () => {
  it('builds trades and fills from executions with the core engine', async () => {
    const accountId = await accountWith(alice, SCALE_IN_OUT);
    const res = await as(h.app, alice).post(`/api/accounts/${accountId}/rebuild`);
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ trades: 1, open: 0, created: 1, updated: 0, removed: 0 });

    const trade = await h.prisma.trade.findFirstOrThrow({
      where: { accountId },
      include: { fills: true },
    });
    expect(trade.netPnl!.toString()).toBe('296');
    expect(trade.avgEntry.toString()).toBe('11');
    expect(trade.fills).toHaveLength(4);
    expect((await as(h.app, alice).get(`/api/accounts/${accountId}`)).json()).toMatchObject({
      tradeCount: 1,
    });
  });

  it('changing the P&L method rebuilds and keeps annotations on the same trade', async () => {
    // Open position: the method changes realized P&L of the partial exit.
    const accountId = await accountWith(alice, SCALE_IN_OUT.slice(0, 3));
    await as(h.app, alice).post(`/api/accounts/${accountId}/rebuild`);
    const before = await h.prisma.trade.findFirstOrThrow({ where: { accountId } });
    expect(before.grossPnl!.toString()).toBe('350'); // FIFO
    expect(before.isOpen).toBe(true);
    expect(before.openQuantity.toString()).toBe('50');

    const tag = await h.prisma.tag.create({ data: { userId: alice.id, name: 'Keep me' } });
    await h.prisma.trade.update({
      where: { id: before.id },
      data: { notes: 'my notes', rating: 4, tags: { create: { tagId: tag.id } } },
    });

    const res = await as(h.app, alice).patch(`/api/accounts/${accountId}`, { pnlMethod: 'LIFO' });
    expect(res.json()).toMatchObject({ pnlMethod: 'LIFO' });

    const after = await h.prisma.trade.findFirstOrThrow({
      where: { accountId },
      include: { tags: true },
    });
    expect(after.id).toBe(before.id);
    expect(after.grossPnl!.toString()).toBe('250'); // LIFO
    expect(after.notes).toBe('my notes');
    expect(after.rating).toBe(4);
    expect(after.tags.map((t) => t.tagId)).toEqual([tag.id]);
  });

  it('recomputes the R-multiple from a stored initial risk', async () => {
    const accountId = await accountWith(alice, SCALE_IN_OUT);
    await as(h.app, alice).post(`/api/accounts/${accountId}/rebuild`);
    await h.prisma.trade.updateMany({ where: { accountId }, data: { initialRisk: '100' } });
    await as(h.app, alice).post(`/api/accounts/${accountId}/rebuild`);
    const trade = await h.prisma.trade.findFirstOrThrow({ where: { accountId } });
    expect(trade.rMultiple!.toString()).toBe('2.96');
  });

  it('removes trades whose executions are gone', async () => {
    const accountId = await accountWith(alice, SCALE_IN_OUT);
    await as(h.app, alice).post(`/api/accounts/${accountId}/rebuild`);
    await h.prisma.execution.deleteMany({ where: { accountId } });
    const res = await as(h.app, alice).post(`/api/accounts/${accountId}/rebuild`);
    expect(res.json()).toMatchObject({ trades: 0, removed: 1 });
    expect(await h.prisma.trade.count({ where: { accountId } })).toBe(0);
  });

  it("cannot rebuild another user's account", async () => {
    const accountId = await accountWith(alice, SCALE_IN_OUT);
    const res = await as(h.app, bob).post(`/api/accounts/${accountId}/rebuild`);
    expect(res.statusCode).toBe(404);
  });
});
