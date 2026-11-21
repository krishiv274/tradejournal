'use client';

import { Check } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

export interface Choice<T extends string> {
  value: T;
  label: string;
  description?: string;
  preview?: ReactNode;
}

/** Radio group rendered as selectable cards. */
export function ChoiceCards<T extends string>({
  name,
  legend,
  value,
  options,
  onChange,
  columns = 3,
}: {
  name: string;
  legend: string;
  value: T;
  options: Choice<T>[];
  onChange: (value: T) => void;
  columns?: 2 | 3;
}) {
  return (
    <fieldset>
      <legend className="mb-2 text-[13px] font-medium text-foreground/90">{legend}</legend>
      <div className={cn('grid gap-3', columns === 3 ? 'sm:grid-cols-3' : 'sm:grid-cols-2')}>
        {options.map((o) => {
          const checked = o.value === value;
          return (
            <label
              key={o.value}
              className={cn(
                'relative flex cursor-pointer flex-col gap-1 rounded-xl border p-4 transition-[border-color,box-shadow,transform] duration-200 hover:-translate-y-0.5 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring',
                checked
                  ? 'border-accent bg-accent-soft/40 shadow-[0_0_28px_-10px_var(--glow)]'
                  : 'border-border bg-surface hover:border-accent/40',
              )}
            >
              <input
                type="radio"
                name={name}
                value={o.value}
                checked={checked}
                onChange={() => onChange(o.value)}
                className="sr-only"
              />
              {o.preview}
              <span className="flex items-center justify-between text-sm font-medium">
                {o.label}
                <span
                  className={cn(
                    'flex h-5 w-5 items-center justify-center rounded-full border transition-colors',
                    checked ? 'border-accent bg-accent text-accent-foreground' : 'border-border',
                  )}
                >
                  {checked && <Check className="animate-pop h-3 w-3" aria-hidden="true" />}
                </span>
              </span>
              {o.description && <span className="text-xs text-muted">{o.description}</span>}
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
