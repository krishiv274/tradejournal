import type { ImportedExecution } from '@tradejournal/core';

export interface BrokerSession {
  accessToken: string;
  /** When the broker invalidates the token (both supported brokers: daily). */
  expiresAt: Date | null;
  externalAccountId: string | null;
}

/**
 * An official broker API that can push fills into an account. The OAuth-style
 * flow: authorizeUrl → user logs in at the broker → callback with a code →
 * exchange → store the (encrypted) session → fetchFills on a schedule.
 */
export interface BrokerConnector {
  id: string;
  label: string;
  /** Server has API credentials for this broker. */
  configured: boolean;
  /** Account currencies this broker can hold (the UI only offers it for those). */
  currencies: string[];
  authorizeUrl(state: string, redirectUri: string): string;
  /** Reads the one-time code from the callback query. */
  codeFrom(query: Record<string, string | undefined>): string | undefined;
  exchange(code: string, redirectUri: string): Promise<BrokerSession>;
  /** Fills the broker reports for the session (today's tradebook for both brokers). */
  fetchFills(session: BrokerSession, timeZone: string): Promise<ImportedExecution[]>;
}

/** A broker API answered with an error; the message is safe to show the user. */
export class BrokerApiError extends Error {
  constructor(
    message: string,
    readonly sessionExpired = false,
  ) {
    super(message);
  }
}

export type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;

export async function brokerJson<T>(
  fetchFn: FetchLike,
  broker: string,
  url: string,
  init?: RequestInit,
): Promise<T> {
  let res: Response;
  try {
    res = await fetchFn(url, init);
  } catch {
    throw new BrokerApiError(`${broker} could not be reached. Try again shortly.`);
  }
  const body = (await res.json().catch(() => null)) as {
    message?: string;
    errors?: { message?: string }[];
  } | null;
  if (res.status === 401 || res.status === 403) {
    throw new BrokerApiError(
      `${broker} session expired or was revoked. Reconnect the account.`,
      true,
    );
  }
  if (!res.ok || body === null) {
    const detail = body?.message ?? body?.errors?.[0]?.message ?? `HTTP ${res.status}`;
    throw new BrokerApiError(`${broker} API error: ${detail}`);
  }
  return body as T;
}
