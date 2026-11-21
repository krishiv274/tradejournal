'use client';

import { useQuery } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { authClient } from '@/lib/auth-client';

export function AuthHeading({ title, subtitle }: { title: string; subtitle: ReactNode }) {
  return (
    <div className="mb-8">
      <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
      <p className="mt-2 text-sm text-muted">{subtitle}</p>
    </div>
  );
}

export function FormError({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <p
      role="alert"
      data-testid="form-error"
      className="animate-pop rounded-lg border border-loss/40 bg-loss/10 px-3 py-2 text-sm text-loss"
    >
      {message}
    </p>
  );
}

const PROVIDER_LABEL: Record<string, string> = { github: 'GitHub', google: 'Google' };

/** OAuth buttons for whichever providers the API has credentials for. */
export function OAuthButtons({ callbackURL }: { callbackURL: string }) {
  const { data } = useQuery({
    queryKey: ['auth', 'providers'],
    queryFn: async () => {
      const res = await fetch('/api/auth/providers');
      return res.ok ? ((await res.json()) as { providers: string[] }).providers : [];
    },
    staleTime: Infinity,
  });
  if (!data?.length) return null;
  return (
    <div className="animate-fade">
      <div className="my-6 flex items-center gap-3 text-xs text-muted">
        <span className="h-px flex-1 bg-border" />
        or continue with
        <span className="h-px flex-1 bg-border" />
      </div>
      <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${data.length}, 1fr)` }}>
        {data.map((p) => (
          <Button
            key={p}
            variant="outline"
            onClick={() => void authClient.signIn.social({ provider: p, callbackURL })}
          >
            {PROVIDER_LABEL[p] ?? p}
          </Button>
        ))}
      </div>
    </div>
  );
}
