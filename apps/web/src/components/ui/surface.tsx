import type { HTMLAttributes } from 'react';
import { cn } from '@/lib/utils';

export function Card({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn('rounded-2xl border border-border bg-surface p-5 shadow-sm', className)}
      {...props}
    />
  );
}

const BADGE_TONES = {
  neutral: 'bg-surface-raised text-muted',
  accent: 'bg-accent-soft text-accent-strong',
  profit: 'bg-profit/15 text-profit',
  loss: 'bg-loss/15 text-loss',
  warning: 'bg-warning/15 text-warning',
} as const;

export function Badge({
  tone = 'neutral',
  className,
  ...props
}: HTMLAttributes<HTMLSpanElement> & { tone?: keyof typeof BADGE_TONES }) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold tracking-wide',
        BADGE_TONES[tone],
        className,
      )}
      {...props}
    />
  );
}

/** Shimmering placeholder shown while data loads. */
export function Skeleton({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        'animate-shimmer rounded-lg bg-[linear-gradient(90deg,var(--surface-raised)_0%,var(--border)_50%,var(--surface-raised)_100%)] bg-[length:200%_100%]',
        className,
      )}
      {...props}
    />
  );
}
