import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { as, createHarness, signUp, type Harness, type TestUser } from '../test/harness.js';

/**
 * Phase 1 AC: user A can never read or modify user B's data. Another user's
 * resource must look exactly like a missing one (404), so ids are not probeable.
 */
let h: Harness;
let alice: TestUser;
let bob: TestUser;
let aliceAccountId: string;

beforeAll(async () => {
  h = await createHarness();
  alice = await signUp(h.app, 'alice');
  bob = await signUp(h.app, 'bob');
  const res = await as(h.app, alice).post('/api/accounts', {
    name: 'Alice Zerodha',
    currency: 'INR',
  });
  aliceAccountId = res.json<{ id: string }>().id;
  await h.prisma.trade.create({
    data: {
      userId: alice.id,
      accountId: aliceAccountId,
      symbol: 'RELIANCE',
      side: 'LONG',
      openedAt: new Date('2026-11-03T04:00:00Z'),
      closedAt: new Date('2026-11-03T05:00:00Z'),
      quantity: '10',
      avgEntry: '2450.50',
      avgExit: '2475.25',
      grossPnl: '247.50',
      netPnl: '223.90',
    },
  });
});
afterAll(async () => {
  await h.close();
});

describe('user isolation', () => {
  it("does not list another user's accounts", async () => {
    const list = (await as(h.app, bob).get('/api/accounts?includeArchived=true')).json<unknown[]>();
    expect(list).toEqual([]);
  });

  it.each([
    ['GET', () => as(h.app, bob).get(`/api/accounts/${aliceAccountId}`)],
    ['PATCH', () => as(h.app, bob).patch(`/api/accounts/${aliceAccountId}`, { name: 'pwned' })],
    ['archive', () => as(h.app, bob).post(`/api/accounts/${aliceAccountId}/archive`)],
    ['unarchive', () => as(h.app, bob).post(`/api/accounts/${aliceAccountId}/unarchive`)],
    ['DELETE', () => as(h.app, bob).del(`/api/accounts/${aliceAccountId}`)],
  ])("returns 404 for %s on another user's account", async (_label, request) => {
    const res = await request();
    expect(res.statusCode).toBe(404);
    expect(res.json()).toEqual({ error: 'Account not found' });
  });

  it("leaves the owner's account untouched after those attempts", async () => {
    const res = await as(h.app, alice).get(`/api/accounts/${aliceAccountId}`);
    expect(res.json()).toMatchObject({ name: 'Alice Zerodha', archivedAt: null, tradeCount: 1 });
  });

  it("excludes another user's trades from the summary", async () => {
    const bobSummary = (await as(h.app, bob).get('/api/trades/summary')).json();
    expect(bobSummary).toEqual({ accountCount: 0, tradeCount: 0, byCurrency: [] });
    const aliceSummary = (await as(h.app, alice).get('/api/trades/summary')).json();
    expect(aliceSummary).toMatchObject({ tradeCount: 1 });
  });

  it('rejects a smuggled userId when creating an account', async () => {
    const res = await as(h.app, bob).post('/api/accounts', { name: 'x', userId: alice.id });
    expect(res.statusCode).toBe(400);
  });

  it("settings updates only touch the caller's own profile", async () => {
    await as(h.app, bob).patch('/api/me', { name: 'Bob B', currency: 'EUR' });
    const aliceMe = (await as(h.app, alice).get('/api/me')).json<{
      name: string;
      currency: string;
    }>();
    expect(aliceMe.name).toBe('Test alice');
    expect(aliceMe.currency).toBe('USD');
  });

  it('rejects writes from an untrusted origin', async () => {
    const res = await h.app.inject({
      method: 'POST',
      url: '/api/accounts',
      headers: { cookie: alice.cookie, origin: 'https://evil.example' },
      payload: { name: 'csrf' },
    });
    expect(res.statusCode).toBe(403);
  });
});
