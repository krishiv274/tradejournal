import {
  forwardRef,
  useId,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
} from 'react';
import { ChevronDown } from 'lucide-react';
import { cn } from '@/lib/utils';

const control =
  'w-full rounded-lg border border-border bg-surface px-3 text-sm text-foreground outline-none placeholder:text-muted/70 transition-[border-color,box-shadow] duration-200 hover:border-accent/40 focus:border-accent focus:shadow-[0_0_0_3px_var(--ring)] disabled:opacity-60 aria-[invalid=true]:border-loss aria-[invalid=true]:focus:shadow-[0_0_0_3px_color-mix(in_oklch,var(--loss)_35%,transparent)]';

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(
  function Input({ className, ...props }, ref) {
    return <input ref={ref} className={cn(control, 'h-10', className)} {...props} />;
  },
);

export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement>>(
  function Select({ className, children, ...props }, ref) {
    return (
      <div className="relative">
        <select
          ref={ref}
          className={cn(control, 'h-10 cursor-pointer appearance-none pr-9', className)}
          {...props}
        >
          {children}
        </select>
        <ChevronDown
          className="pointer-events-none absolute top-1/2 right-3 h-4 w-4 -translate-y-1/2 text-muted"
          aria-hidden="true"
        />
      </div>
    );
  },
);

interface FieldProps {
  label: string;
  error?: string | undefined;
  hint?: ReactNode;
  className?: string;
  children: (props: {
    id: string;
    'aria-invalid': boolean;
    'aria-describedby'?: string;
  }) => ReactNode;
}

/** Label + control + hint/error, wired up for accessibility. */
export function Field({ label, error, hint, className, children }: FieldProps) {
  const id = useId();
  const descId = `${id}-desc`;
  const hasDesc = Boolean(error || hint);
  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      <label htmlFor={id} className="text-[13px] font-medium text-foreground/90">
        {label}
      </label>
      {children({
        id,
        'aria-invalid': Boolean(error),
        ...(hasDesc ? { 'aria-describedby': descId } : {}),
      })}
      {hasDesc && (
        <p
          id={descId}
          className={cn('text-xs', error ? 'animate-fade text-loss' : 'text-muted')}
          role={error ? 'alert' : undefined}
        >
          {error ?? hint}
        </p>
      )}
    </div>
  );
}
