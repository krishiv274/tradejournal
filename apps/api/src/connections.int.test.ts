import { connectionSchema } from '@tradejournal/shared';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  APP_URL,
  as,
  createHarness,
  jsonResponse,
  signUp,
  type Harness,
  type TestUser,
} from '../test/harness.js';
import { nextSixAmIst } from './connectors/india.js';

/** A stand-in for Kite Connect: records calls, answers like the real API. */
const kite = {
  calls: [] as { url: string; init?: RequestInit }[],
  tradesStatus: 200,
  trades: [
    {
      trade_id: 'K1',
      exchange: 'NSE',
      tradingsymbol: 'INFY',
      transaction_type: 'BUY',
      product: 'MIS',
      quantity: 20,
      average_price: 1520.5,
      fill_timestamp: '2026-11-20 09:20:15',
    },
    {
      trade_id: 'K2',
      exchange: 'NSE',
      tradingsymbol: 'INFY',
      transaction_type: 'SELL',
      product: 'MIS',
      quantity: 20,
      average_price: 1531.25,
      fill_timestamp: '2026-11-20 11:45:00',
    },
  ],
};

async function fakeKite(url: string, init?: RequestInit): Promise<Response> {
  kite.calls.push({ url, ...(init ? { init } : {}) });
  if (url.endsWith('/session/token')) {
    return jsonResponse({
      status: 'success',
      data: { access_token: 'SECRET-ACCESS-TOKEN', user_id: 'AB1234' },
    });
  }
  if (url.endsWith('/trades')) {
    return kite.tradesStatus === 200
      ? jsonResponse({ status: 'success', data: kite.trades })
      : jsonResponse(
          { status: 'error', message: 'Incorrect `api_key` or `access_token`.' },
          kite.tradesStatus,
        );
  }
  return jsonResponse({ message: 'not found' }, 404);
}

let h: Harness;
let alice: TestUser;
let bob: TestUser;

beforeAll(async () => {
  h = await createHarness({ fetch: fakeKite });
  alice = await signUp(h.app, 'sync-alice');
  bob = await signUp(h.app, 'sync-bob');
});
beforeEach(() => {
  kite.calls.length = 0;
  kite.tradesStatus = 200;
});
afterAll(async () => {
  await h.close();
});

async function account(user: TestUser) {
  return (
    await as(h.app, user).post('/api/accounts', {
      name: 'Kite',
      currency: 'INR',
      timezone: 'Asia/Kolkata',
    })
  ).json<{
    id: string;
  }>().id;
}

/** Runs the OAuth dance: authorize → broker redirect → our callback. */
async function connect(user: TestUser, accountId: string) {
  const auth = await as(h.app, user).post(
    `/api/accounts/${accountId}/connections/zerodha/authorize`,
  );
  expect(auth.statusCode).toBe(200);
  const loginUrl = new URL(auth.json<{ url: string }>().url);
  const state = new URLSearchParams(loginUrl.searchParams.get('redirect_params')!).get('state')!;
  return h.app.inject({
    method: 'GET',
    url: `/api/connections/callback/zerodha?request_token=REQ123&status=success&state=${encodeURIComponent(state)}`,
    headers: { cookie: user.cookie },
  });
}

async function connectionOf(user: TestUser, accountId: string) {
  const list = (await as(h.app, user).get(`/api/accounts/${accountId}/connections`)).json<
    unknown[]
  >();
  return connectionSchema.parse(list[0]);
}

describe('broker connections', () => {
  it('lists connectors and whether each is configured', async () => {
    const list = (await as(h.app, alice).get('/api/brokers')).json();
    expect(list).toEqual([
      { id: 'zerodha', label: 'Zerodha (Kite Connect)', configured: true, currencies: ['INR'] },
      { id: 'upstox', label: 'Upstox (API v2)', configured: false, currencies: ['INR'] },
    ]);
  });

  it('builds the Kite login URL with the API key and a signed state', async () => {
    const accountId = await account(alice);
    const res = await as(h.app, alice).post(
      `/api/accounts/${accountId}/connections/zerodha/authorize`,
    );
    const url = new URL(res.json<{ url: string }>().url);
    expect(url.origin + url.pathname).toBe('https://kite.zerodha.com/connect/login');
    expect(url.searchParams.get('api_key')).toBe('kite-test-key');
    expect(url.searchParams.get('v')).toBe('3');
    expect(url.searchParams.get('redirect_params')).toMatch(/^state=/);
  });

  it('refuses an unconfigured broker', async () => {
    const accountId = await account(alice);
    const res = await as(h.app, alice).post(
      `/api/accounts/${accountId}/connections/upstox/authorize`,
    );
    expect(res.statusCode).toBe(409);
  });

  it('connects, stores the token encrypted and syncs fills into trades', async () => {
    const accountId = await account(alice);
    const res = await connect(alice, accountId);
    expect(res.statusCode).toBe(302);
    expect(res.headers.location).toBe(`${APP_URL}/settings/accounts?connected=zerodha`);

    // Kite session checksum = sha256(api_key + request_token + api_secret).
    const session = kite.calls.find((c) => c.url.endsWith('/session/token'))!;
    const form = new URLSearchParams(String(session.init!.body));
    expect(form.get('request_token')).toBe('REQ123');
    expect(form.get('checksum')).toMatch(/^[0-9a-f]{64}$/);

    const conn = await connectionOf(alice, accountId);
    expect(conn).toMatchObject({ status: 'ACTIVE', externalAccountId: 'AB1234', lastError: null });
    expect(conn.lastSyncAt).not.toBeNull();
    const row = await h.prisma.brokerConnection.findUniqueOrThrow({ where: { id: conn.id } });
    expect(row.credentialsEnc).toMatch(/^v1\./);
    expect(row.credentialsEnc).not.toContain('SECRET-ACCESS-TOKEN');

    const fills = await h.prisma.execution.findMany({
      where: { accountId },
      orderBy: { executedAt: 'asc' },
    });
    expect(fills.map((f) => [f.externalId, f.source, f.executedAt.toISOString()])).toEqual([
      ['zerodha:id:K1', 'SYNC', '2026-11-20T03:50:15.000Z'],
      ['zerodha:id:K2', 'SYNC', '2026-11-20T06:15:00.000Z'],
    ]);
    const trade = await h.prisma.trade.findFirstOrThrow({ where: { accountId } });
    expect(trade.isOpen).toBe(false);

    const syncs = await h.prisma.importJob.findMany({ where: { accountId } });
    expect(syncs).toEqual([
      expect.objectContaining({ source: 'sync:zerodha', status: 'SUCCEEDED', importedCount: 2 }),
    ]);
  });

  it('a second sync adds nothing new (fills dedupe by trade id)', async () => {
    const accountId = await account(alice);
    await connect(alice, accountId);
    const conn = await connectionOf(alice, accountId);
    const res = await as(h.app, alice).post(`/api/connections/${conn.id}/sync`);
    expect(res.statusCode).toBe(200);
    expect(await h.prisma.execution.count({ where: { accountId } })).toBe(2);
    const latest = await h.prisma.importJob.findFirstOrThrow({
      where: { accountId },
      orderBy: { createdAt: 'desc' },
    });
    expect(latest).toMatchObject({ importedCount: 0, duplicateCount: 2 });
  });

  it('a rejected token surfaces as ERROR with a message (Phase 3 AC)', async () => {
    const accountId = await account(alice);
    await connect(alice, accountId);
    const conn = await connectionOf(alice, accountId);
    kite.tradesStatus = 403;
    const res = await as(h.app, alice).post(`/api/connections/${conn.id}/sync`);
    expect(res.json()).toMatchObject({
      status: 'ERROR',
      lastError: 'Zerodha session expired or was revoked. Reconnect the account.',
    });
    const job = await h.prisma.importJob.findFirstOrThrow({
      where: { accountId, status: 'FAILED' },
    });
    expect(job.error).toMatch(/session expired/);

    // Reconnecting clears the error.
    kite.tradesStatus = 200;
    await connect(alice, accountId);
    expect(await connectionOf(alice, accountId)).toMatchObject({
      status: 'ACTIVE',
      lastError: null,
    });
  });

  it('an expired session fails fast without calling the broker', async () => {
    const accountId = await account(alice);
    await connect(alice, accountId);
    const conn = await connectionOf(alice, accountId);
    await h.prisma.brokerConnection.update({
      where: { id: conn.id },
      data: { tokenExpiresAt: new Date(Date.now() - 1000) },
    });
    kite.calls.length = 0;
    const res = await as(h.app, alice).post(`/api/connections/${conn.id}/sync`);
    expect(res.json<{ lastError: string }>().lastError).toMatch(/session expired. Reconnect/);
    expect(kite.calls).toHaveLength(0);
  });

  it('an unreachable broker is reported, not thrown', async () => {
    const accountId = await account(alice);
    await connect(alice, accountId);
    const conn = await connectionOf(alice, accountId);
    kite.tradesStatus = 500;
    const res = await as(h.app, alice).post(`/api/connections/${conn.id}/sync`);
    expect(res.json<{ lastError: string }>().lastError).toMatch(/Zerodha API error/);
  });

  it('rejects a tampered or foreign OAuth state', async () => {
    const accountId = await account(alice);
    const bad = await h.app.inject({
      method: 'GET',
      url: '/api/connections/callback/zerodha?request_token=R&state=forged.sig',
      headers: { cookie: alice.cookie },
    });
    expect(String(bad.headers.location)).toMatch(/connectError=/);

    // Alice's state used in Bob's browser session.
    const auth = await as(h.app, alice).post(
      `/api/accounts/${accountId}/connections/zerodha/authorize`,
    );
    const state = new URLSearchParams(
      new URL(auth.json<{ url: string }>().url).searchParams.get('redirect_params')!,
    ).get('state')!;
    const foreign = await h.app.inject({
      method: 'GET',
      url: `/api/connections/callback/zerodha?request_token=R&state=${encodeURIComponent(state)}`,
      headers: { cookie: bob.cookie },
    });
    expect(String(foreign.headers.location)).toMatch(/connectError=/);
    expect(await h.prisma.brokerConnection.count({ where: { accountId } })).toBe(0);
  });

  it('can pause sync and disconnect; other users cannot', async () => {
    const accountId = await account(alice);
    await connect(alice, accountId);
    const conn = await connectionOf(alice, accountId);
    expect((await as(h.app, bob).post(`/api/connections/${conn.id}/sync`)).statusCode).toBe(404);
    expect((await as(h.app, bob).del(`/api/connections/${conn.id}`)).statusCode).toBe(404);

    const paused = await as(h.app, alice).patch(`/api/connections/${conn.id}`, {
      syncEnabled: false,
    });
    expect(paused.json()).toMatchObject({ syncEnabled: false });
    expect((await as(h.app, alice).del(`/api/connections/${conn.id}`)).statusCode).toBe(204);
    // Synced executions stay after disconnecting.
    expect(await h.prisma.execution.count({ where: { accountId } })).toBe(2);
  });

  it('Kite sessions expire at the next 06:00 IST', () => {
    expect(nextSixAmIst(new Date('2026-11-20T10:00:00Z')).toISOString()).toBe(
      '2026-11-21T00:30:00.000Z',
    );
    expect(nextSixAmIst(new Date('2026-11-20T00:10:00Z')).toISOString()).toBe(
      '2026-11-20T00:30:00.000Z',
    );
  });
});
