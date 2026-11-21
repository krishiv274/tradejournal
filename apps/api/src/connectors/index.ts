import type { ApiEnv } from '@tradejournal/shared';
import { upstoxConnector, zerodhaConnector } from './india.js';
import type { BrokerConnector, FetchLike } from './types.js';

export * from './types.js';

/** Official-API connectors; each is `configured` only when its credentials are set. */
export function createConnectors(
  env: Pick<
    ApiEnv,
    'ZERODHA_API_KEY' | 'ZERODHA_API_SECRET' | 'UPSTOX_CLIENT_ID' | 'UPSTOX_CLIENT_SECRET'
  >,
  fetchFn: FetchLike = fetch,
): Map<string, BrokerConnector> {
  const list = [
    zerodhaConnector({ key: env.ZERODHA_API_KEY, secret: env.ZERODHA_API_SECRET }, fetchFn),
    upstoxConnector({ key: env.UPSTOX_CLIENT_ID, secret: env.UPSTOX_CLIENT_SECRET }, fetchFn),
  ];
  return new Map(list.map((c) => [c.id, c]));
}
