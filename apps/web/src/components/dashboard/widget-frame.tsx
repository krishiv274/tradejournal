import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

/** Card chrome every dashboard widget shares: title row, optional actions, body. */
export function WidgetFrame({
  title,
  subtitle,
  actions,
  children,
  className,
  bodyClassName,
}: {
  title: string;
  subtitle?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
}) {
  return (
    <section
      className={cn(
        'flex h-full min-h-0 flex-col rounded-2xl border border-border bg-surface p-4 shadow-sm hover:border-accent/30',
        className,
      )}
    >
      <header className="mb-3 flex min-h-8 items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="truncate text-sm font-semibold tracking-tight">{title}</h2>
          {subtitle && <p className="truncate text-xs text-muted">{subtitle}</p>}
        </div>
        {actions && <div className="flex shrink-0 items-center gap-1">{actions}</div>}
      </header>
      <div className={cn('relative min-h-0 flex-1', bodyClassName)}>{children}</div>
    </section>
  );
}

/** Centered message for widgets with nothing to show yet. */
export function EmptyWidget({ children }: { children: ReactNode }) {
  return (
    <div className="flex h-full items-center justify-center px-4 text-center text-sm text-muted">
      {children}
    </div>
  );
}

/** Small segmented control used inside widget headers. */
export function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  options: readonly { value: T; label: string }[];
  onChange: (v: T) => void;
  label: string;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="flex rounded-lg bg-surface-raised p-0.5">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={o.value === value}
          onClick={() => onChange(o.value)}
          className={cn(
            'rounded-md px-2 py-1 text-[11px] font-medium text-muted outline-none focus-visible:ring-2 focus-visible:ring-ring',
            o.value === value && 'bg-surface text-foreground shadow-sm',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
