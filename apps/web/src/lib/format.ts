import { CURRENCIES, type Currency } from '@tradejournal/shared';

/**
 * Formats a decimal *string* as money. Intl.NumberFormat accepts numeric
 * strings and formats them exactly, so no float conversion happens (ADR-007).
 */
export function formatMoney(value: string, currency: string, opts: { signed?: boolean } = {}) {
  const minor = CURRENCIES[currency as Currency]?.minorUnits ?? 2;
  const fmt = new Intl.NumberFormat(currency === 'INR' ? 'en-IN' : 'en-US', {
    style: 'currency',
    currency,
    minimumFractionDigits: minor,
    maximumFractionDigits: minor,
    signDisplay: opts.signed ? 'exceptZero' : 'auto',
  });
  return fmt.format(value as unknown as number);
}

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const letters = parts.length > 1 ? [parts[0]![0], parts.at(-1)![0]] : [name.slice(0, 2)];
  return letters.join('').toUpperCase();
}
