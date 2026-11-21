'use client';

import type { ThemePreference } from '@tradejournal/shared';
import { useQueryClient } from '@tanstack/react-query';
import { Monitor, Moon, Sun } from 'lucide-react';
import { useTheme } from 'next-themes';
import { useSyncExternalStore } from 'react';
import { Button } from '@/components/ui/button';
import { keys, useUpdateMe } from '@/lib/queries';

const ORDER = ['dark', 'light', 'system'] as const;
type ThemeChoice = (typeof ORDER)[number];

const LABEL: Record<ThemeChoice, string> = {
  light: 'Light theme',
  dark: 'Dark theme',
  system: 'System theme',
};

export const toPreference = (t: ThemeChoice) => t.toUpperCase() as ThemePreference;

// True only after hydration; the stored theme is unknown during SSR.
const subscribe = () => () => undefined;
export function useMounted(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
}

export function ThemeToggle() {
  const { theme, setTheme } = useTheme();
  const mounted = useMounted();
  const qc = useQueryClient();
  const updateMe = useUpdateMe();
  const current: ThemeChoice =
    mounted && ORDER.includes(theme as ThemeChoice) ? (theme as ThemeChoice) : 'dark';
  const next = ORDER[(ORDER.indexOf(current) + 1) % ORDER.length] ?? 'dark';
  const Icon = current === 'light' ? Sun : current === 'dark' ? Moon : Monitor;

  function onClick() {
    setTheme(next);
    // Signed in → remember the choice on the account so it follows the user.
    if (qc.getQueryData(keys.me)) updateMe.mutate({ theme: toPreference(next) });
  }

  return (
    <Button
      variant="ghost"
      size="icon"
      onClick={onClick}
      aria-label={`${LABEL[current]} (switch to ${next})`}
      title={LABEL[current]}
      data-testid="theme-toggle"
      data-theme-choice={current}
    >
      <Icon key={current} className="animate-pop h-4 w-4" aria-hidden="true" />
    </Button>
  );
}
