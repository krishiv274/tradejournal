import { meSchema, type Me } from '@tradejournal/shared';
import { cookies } from 'next/headers';

const API_URL = (process.env.API_URL ?? 'http://localhost:4000').replace(/\/$/, '');

/**
 * Server-side session lookup: forwards the browser's cookies straight to the
 * API (no proxy hop). Returns null when signed out or the API is unreachable.
 */
export async function getCurrentUser(): Promise<Me | null> {
  const jar = await cookies();
  const cookie = jar
    .getAll()
    .map((c) => `${c.name}=${c.value}`)
    .join('; ');
  if (!cookie) return null;
  try {
    const res = await fetch(`${API_URL}/api/me`, { headers: { cookie }, cache: 'no-store' });
    if (!res.ok) return null;
    return meSchema.parse(await res.json());
  } catch {
    return null;
  }
}
