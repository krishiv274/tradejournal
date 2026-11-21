'use client';

import { healthResponseSchema } from '@tradejournal/shared';
import { useEffect, useState } from 'react';
import { cn } from '@/lib/utils';

type Status = 'checking' | 'ok' | 'degraded' | 'offline';

// Same-origin: proxied to the API's /health by next.config rewrites.
const HEALTH_URL = '/api/health';
const POLL_MS = 30_000;

const STYLE: Record<Status, { dot: string; label: string }> = {
  checking: { dot: 'bg-muted', label: 'Checking API' },
  ok: { dot: 'bg-profit', label: 'API online' },
  degraded: { dot: 'bg-warning', label: 'API degraded' },
  offline: { dot: 'bg-loss', label: 'API offline' },
};

export function ApiStatus() {
  const [status, setStatus] = useState<Status>('checking');

  useEffect(() => {
    let cancelled = false;
    async function check() {
      try {
        const res = await fetch(HEALTH_URL, { cache: 'no-store' });
        const body = healthResponseSchema.parse(await res.json());
        if (!cancelled) setStatus(body.status);
      } catch {
        if (!cancelled) setStatus('offline');
      }
    }
    void check();
    const id = setInterval(() => void check(), POLL_MS);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, []);

  const s = STYLE[status];
  return (
    <span
      className="hidden items-center gap-2 text-xs text-muted sm:inline-flex"
      data-testid="api-status"
      data-status={status}
      role="status"
    >
      <span className={cn('h-2 w-2 rounded-full', s.dot)} aria-hidden="true" />
      {s.label}
    </span>
  );
}
