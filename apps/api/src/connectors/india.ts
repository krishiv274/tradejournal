import { createHash } from 'node:crypto';
import { indianFillFromApi, parseDateTime, type ImportedExecution } from '@tradejournal/core';
import {
  BrokerApiError,
  brokerJson,
  type BrokerConnector,
  type BrokerSession,
  type FetchLike,
} from './types.js';

/** Both Indian APIs invalidate sessions at 06:00 IST the next morning. */
function nextSixAmIst(now = new Date()): Date {
  const ist = new Date(now.getTime() + 5.5 * 3_600_000);
  const six =
    Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate(), 6) - 5.5 * 3_600_000;
  return new Date(six > now.getTime() ? six : six + 86_400_000);
}

interface Credentials {
  key?: string | undefined;
  secret?: string | undefined;
}

// ─────────────────────────────────────────── Zerodha Kite Connect v3

interface KiteTrade {
  trade_id: string;
  exchange: string;
  tradingsymbol: string;
  transaction_type: 'BUY' | 'SELL';
  product: string;
  quantity: number;
  average_price: number;
  fill_timestamp: string;
}

/**
 * Kite Connect (https://kite.trade/docs/connect/v3/). Login returns a
 * `request_token`; the session call needs sha256(api_key + request_token +
 * api_secret). `GET /trades` lists today's fills. Trade ids match the Console
 * tradebook, so synced and imported fills dedupe against each other.
 */
export function zerodhaConnector(creds: Credentials, fetchFn: FetchLike): BrokerConnector {
  const base = 'https://api.kite.trade';
  return {
    id: 'zerodha',
    label: 'Zerodha (Kite Connect)',
    configured: Boolean(creds.key && creds.secret),
    currencies: ['INR'],
    authorizeUrl(state) {
      const params = new URLSearchParams({ v: '3', api_key: creds.key ?? '' });
      // Kite passes redirect_params back to the registered redirect URL untouched.
      params.set('redirect_params', new URLSearchParams({ state }).toString());
      return `https://kite.zerodha.com/connect/login?${params}`;
    },
    codeFrom: (q) => q.request_token,
    async exchange(code) {
      const checksum = createHash('sha256')
        .update(`${creds.key}${code}${creds.secret}`)
        .digest('hex');
      const body = await brokerJson<{ data: { access_token: string; user_id: string } }>(
        fetchFn,
        'Zerodha',
        `${base}/session/token`,
        {
          method: 'POST',
          headers: { 'X-Kite-Version': '3', 'content-type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({ api_key: creds.key ?? '', request_token: code, checksum }),
        },
      );
      return {
        accessToken: body.data.access_token,
        externalAccountId: body.data.user_id,
        expiresAt: nextSixAmIst(),
      };
    },
    async fetchFills(session: BrokerSession, timeZone: string): Promise<ImportedExecution[]> {
      const body = await brokerJson<{ data: KiteTrade[] }>(fetchFn, 'Zerodha', `${base}/trades`, {
        headers: {
          'X-Kite-Version': '3',
          Authorization: `token ${creds.key}:${session.accessToken}`,
        },
      });
      if (!Array.isArray(body.data))
        throw new BrokerApiError('Zerodha API error: unexpected trades payload');
      return body.data.map((t) =>
        indianFillFromApi('zerodha', {
          id: t.trade_id,
          symbol: t.tradingsymbol,
          side: t.transaction_type,
          quantity: String(t.quantity),
          price: String(t.average_price),
          executedAt: parseDateTime(t.fill_timestamp, { timeZone }),
          exchange: t.exchange,
          product: t.product,
        }),
      );
    },
  };
}

// ─────────────────────────────────────────── Upstox API v2

interface UpstoxTrade {
  trade_id: string;
  exchange: string;
  trading_symbol: string;
  transaction_type: 'BUY' | 'SELL';
  product: string;
  quantity: number;
  average_price: number;
  exchange_timestamp: string;
}

/**
 * Upstox API v2 (https://upstox.com/developer/api-documentation): OAuth 2
 * authorization code flow; `GET /v2/order/trades/get-trades-for-day`.
 */
export function upstoxConnector(creds: Credentials, fetchFn: FetchLike): BrokerConnector {
  const base = 'https://api.upstox.com/v2';
  return {
    id: 'upstox',
    label: 'Upstox (API v2)',
    configured: Boolean(creds.key && creds.secret),
    currencies: ['INR'],
    authorizeUrl(state, redirectUri) {
      const params = new URLSearchParams({
        response_type: 'code',
        client_id: creds.key ?? '',
        redirect_uri: redirectUri,
        state,
      });
      return `${base}/login/authorization/dialog?${params}`;
    },
    codeFrom: (q) => q.code,
    async exchange(code, redirectUri) {
      const body = await brokerJson<{ access_token: string; user_id: string }>(
        fetchFn,
        'Upstox',
        `${base}/login/authorization/token`,
        {
          method: 'POST',
          headers: {
            accept: 'application/json',
            'content-type': 'application/x-www-form-urlencoded',
          },
          body: new URLSearchParams({
            code,
            client_id: creds.key ?? '',
            client_secret: creds.secret ?? '',
            redirect_uri: redirectUri,
            grant_type: 'authorization_code',
          }),
        },
      );
      return {
        accessToken: body.access_token,
        externalAccountId: body.user_id,
        expiresAt: nextSixAmIst(),
      };
    },
    async fetchFills(session, timeZone) {
      const body = await brokerJson<{ data: UpstoxTrade[] }>(
        fetchFn,
        'Upstox',
        `${base}/order/trades/get-trades-for-day`,
        { headers: { accept: 'application/json', Authorization: `Bearer ${session.accessToken}` } },
      );
      if (!Array.isArray(body.data))
        throw new BrokerApiError('Upstox API error: unexpected trades payload');
      return body.data.map((t) =>
        indianFillFromApi('upstox', {
          id: t.trade_id,
          symbol: t.trading_symbol,
          side: t.transaction_type,
          quantity: String(t.quantity),
          price: String(t.average_price),
          executedAt: parseDateTime(t.exchange_timestamp, { timeZone }),
          exchange: t.exchange,
          product: t.product,
        }),
      );
    },
  };
}

export { nextSixAmIst };
