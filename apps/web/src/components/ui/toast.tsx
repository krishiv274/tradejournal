'use client';

import { CheckCircle2, AlertCircle } from 'lucide-react';
import { useSyncExternalStore } from 'react';
import { cn } from '@/lib/utils';

type ToastTone = 'success' | 'error';
interface ToastItem {
  id: number;
  message: string;
  tone: ToastTone;
}

// Tiny module-level store: toasts can be raised from anywhere (mutations, forms).
let items: ToastItem[] = [];
let nextId = 1;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export function toast(message: string, tone: ToastTone = 'success'): void {
  const id = nextId++;
  items = [...items.slice(-2), { id, message, tone }];
  emit();
  setTimeout(() => {
    items = items.filter((t) => t.id !== id);
    emit();
  }, 3200);
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
const EMPTY: ToastItem[] = [];

export function Toaster() {
  const list = useSyncExternalStore(
    subscribe,
    () => items,
    () => EMPTY,
  );
  return (
    <div
      className="pointer-events-none fixed inset-x-0 bottom-4 z-[60] flex flex-col items-center gap-2 px-4 sm:right-4 sm:left-auto sm:items-end"
      aria-live="polite"
      role="status"
    >
      {list.map((t) => {
        const Icon = t.tone === 'success' ? CheckCircle2 : AlertCircle;
        return (
          <div
            key={t.id}
            data-testid="toast"
            className={cn(
              'animate-pop pointer-events-auto flex items-center gap-2 rounded-xl border bg-surface px-4 py-3 text-sm shadow-[0_8px_40px_-12px_var(--glow)]',
              t.tone === 'success' ? 'border-accent/40' : 'border-loss/50',
            )}
          >
            <Icon
              className={cn('h-4 w-4', t.tone === 'success' ? 'text-accent' : 'text-loss')}
              aria-hidden="true"
            />
            {t.message}
          </div>
        );
      })}
    </div>
  );
}
