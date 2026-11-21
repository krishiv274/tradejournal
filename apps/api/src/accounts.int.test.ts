import { accountSchema, meSchema, tradeSummarySchema } from '@tradejournal/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { as, createHarness, signUp, type Harness, type TestUser } from '../test/harness.js';

let h: Harness;
beforeAll(async () => {
  h = await createHarness();
});
afterAll(async () => {
  await h.close();
});

async function createAccount(user: TestUser, body: object = {}) {
  const res = await as(h.app, user).post('/api/accounts', { name: 'Main', ...body });
  expect(res.statusCode, res.body).toBe(201);
  return accountSchema.parse(res.json());
}

/** Closed trade with a known net P&L, inserted directly (import arrives in Phase 3). */
async function addTrade(user: TestUser, accountId: string, netPnl: string) {
  await h.prisma.trade.create({
    data: {
      userId: user.id,
      accountId,
      symbol: 'INFY',
      side: 'LONG',
      openedAt: new Date('2026-11-02T04:00:00Z'),
      closedAt: new Date('2026-11-02T06:00:00Z'),
      quantity: '10',
      avgEntry: '1500',
      avgExit: '1510',
      grossPnl: netPnl,
      netPnl,
    },
  });
}

describe('user settings', () => {
  it('persists timezone, currency, P&L method and theme', async () => {
    const user = await signUp(h.app, 'settings');
    const res = await as(h.app, user).patch('/api/me', {
      timezone: 'Asia/Kolkata',
      currency: 'INR',
      defaultPnlMethod: 'WAVG',
      theme: 'LIGHT',
      name: 'Priya',
    });
    expect(res.statusCode).toBe(200);
    const me = meSchema.parse((await as(h.app, user).get('/api/me')).json());
    expect(me).toMatchObject({
      timezone: 'Asia/Kolkata',
      currency: 'INR',
      defaultPnlMethod: 'WAVG',
      theme: 'LIGHT',
      name: 'Priya',
    });
  });

  it('rejects invalid values with field-level issues', async () => {
    const user = await signUp(h.app, 'settings-bad');
    const res = await as(h.app, user).patch('/api/me', { timezone: 'Mars/Base', currency: 'XYZ' });
    expect(res.statusCode).toBe(400);
    const paths = res.json<{ issues: { path: string }[] }>().issues.map((i) => i.path);
    expect(paths).toEqual(expect.arrayContaining(['timezone', 'currency']));
  });

  it('cannot change email or id through settings', async () => {
    const user = await signUp(h.app, 'settings-email');
    const res = await as(h.app, user).patch('/api/me', { email: 'hijack@example.test' });
    expect(res.statusCode).toBe(400);
  });
});

describe('accounts CRUD', () => {
  it('creates an account using the user defaults when fields are omitted', async () => {
    const user = await signUp(h.app, 'acct-defaults');
    await as(h.app, user).patch('/api/me', {
      currency: 'INR',
      timezone: 'Asia/Kolkata',
      defaultPnlMethod: 'LIFO',
    });
    const account = await createAccount(user, { broker: 'Zerodha' });
    expect(account).toMatchObject({
      name: 'Main',
      broker: 'Zerodha',
      currency: 'INR',
      timezone: 'Asia/Kolkata',
      pnlMethod: 'LIFO',
      type: 'LIVE',
      status: 'ACTIVE',
      initialBalance: '0',
      archivedAt: null,
      tradeCount: 0,
    });
  });

  it('supports live, demo and prop accounts with exact decimal balances', async () => {
    const user = await signUp(h.app, 'acct-types');
    const live = await createAccount(user, { type: 'LIVE', initialBalance: '500000.25' });
    const demo = await createAccount(user, { name: 'Paper', type: 'DEMO' });
    const prop = await createAccount(user, { name: 'Funded', type: 'PROP', currency: 'USD' });
    expect([live.type, demo.type, prop.type]).toEqual(['LIVE', 'DEMO', 'PROP']);
    expect(live.initialBalance).toBe('500000.25');

    const list = (await as(h.app, user).get('/api/accounts')).json<unknown[]>();
    expect(list).toHaveLength(3);
  });

  it('reads, updates and deletes an account', async () => {
    const user = await signUp(h.app, 'acct-crud');
    const account = await createAccount(user);
    const api = as(h.app, user);

    expect((await api.get(`/api/accounts/${account.id}`)).json()).toMatchObject({ id: account.id });

    const patched = await api.patch(`/api/accounts/${account.id}`, {
      name: 'Renamed',
      status: 'INACTIVE',
      pnlMethod: 'WAVG',
    });
    expect(patched.json()).toMatchObject({
      name: 'Renamed',
      status: 'INACTIVE',
      pnlMethod: 'WAVG',
    });

    expect((await api.del(`/api/accounts/${account.id}`)).statusCode).toBe(204);
    expect((await api.get(`/api/accounts/${account.id}`)).statusCode).toBe(404);
  });

  it('validates input', async () => {
    const user = await signUp(h.app, 'acct-invalid');
    const api = as(h.app, user);
    expect((await api.post('/api/accounts', { name: '' })).statusCode).toBe(400);
    expect((await api.post('/api/accounts', { name: 'x', type: 'MARGIN' })).statusCode).toBe(400);
    expect((await api.post('/api/accounts', { name: 'x', initialBalance: 10.5 })).statusCode).toBe(
      400,
    );
  });
});

describe('archiving', () => {
  it('hides the account and its trades from analytics but keeps the data', async () => {
    const user = await signUp(h.app, 'archive');
    const api = as(h.app, user);
    const inr = await createAccount(user, { name: 'Zerodha', currency: 'INR' });
    const usd = await createAccount(user, { name: 'IBKR', currency: 'USD' });
    await addTrade(user, inr.id, '223.90');
    await addTrade(user, inr.id, '-46.00');
    await addTrade(user, usd.id, '120.50');

    const before = tradeSummarySchema.parse((await api.get('/api/trades/summary')).json());
    expect(before).toEqual({
      accountCount: 2,
      tradeCount: 3,
      byCurrency: [
        { currency: 'INR', tradeCount: 2, netPnl: '177.9', grossPnl: '177.9', fees: '0' },
        { currency: 'USD', tradeCount: 1, netPnl: '120.5', grossPnl: '120.5', fees: '0' },
      ],
    });

    const archived = await api.post(`/api/accounts/${inr.id}/archive`);
    expect(archived.json<{ archivedAt: string | null }>().archivedAt).not.toBeNull();

    const after = tradeSummarySchema.parse((await api.get('/api/trades/summary')).json());
    expect(after).toEqual({
      accountCount: 1,
      tradeCount: 1,
      byCurrency: [
        { currency: 'USD', tradeCount: 1, netPnl: '120.5', grossPnl: '120.5', fees: '0' },
      ],
    });

    // Hidden from the default list, visible on request, data retained.
    const list = (await api.get('/api/accounts')).json<{ id: string }[]>();
    expect(list.map((a) => a.id)).toEqual([usd.id]);
    const all = (await api.get('/api/accounts?includeArchived=true')).json<{ id: string }[]>();
    expect(all.map((a) => a.id)).toEqual([usd.id, inr.id]);
    expect(await h.prisma.trade.count({ where: { accountId: inr.id } })).toBe(2);

    await api.post(`/api/accounts/${inr.id}/unarchive`);
    const restored = tradeSummarySchema.parse((await api.get('/api/trades/summary')).json());
    expect(restored.tradeCount).toBe(3);
  });

  it('archiving twice keeps the original archive time', async () => {
    const user = await signUp(h.app, 'archive-twice');
    const api = as(h.app, user);
    const a = await createAccount(user);
    const first = (await api.post(`/api/accounts/${a.id}/archive`)).json<{ archivedAt: string }>();
    const second = (await api.post(`/api/accounts/${a.id}/archive`)).json<{ archivedAt: string }>();
    expect(second.archivedAt).toBe(first.archivedAt);
  });
});
