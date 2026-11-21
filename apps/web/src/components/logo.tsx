/** TradeJournal mark: an open book whose spine is a rising candle. Original artwork. */
export function Logo({ compact = false }: { compact?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2 font-semibold tracking-tight">
      <svg viewBox="0 0 24 24" className="h-6 w-6 shrink-0 text-accent" aria-hidden="true">
        <path
          d="M3 6.5C5.5 5.2 8.5 5.2 11 6.5V19c-2.5-1.3-5.5-1.3-8 0V6.5ZM21 6.5c-2.5-1.3-5.5-1.3-8 0V19c2.5-1.3 5.5-1.3 8 0V6.5Z"
          fill="currentColor"
          opacity="0.25"
        />
        <rect x="11" y="3" width="2" height="18" rx="1" fill="currentColor" />
        <rect x="10" y="8" width="4" height="7" rx="1" fill="currentColor" />
      </svg>
      {!compact && <span>TradeJournal</span>}
    </span>
  );
}
