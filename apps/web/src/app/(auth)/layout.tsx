import { redirect } from 'next/navigation';
import type { ReactNode } from 'react';
import { Logo } from '@/components/logo';
import { ThemeToggle } from '@/components/theme-toggle';
import { getCurrentUser } from '@/lib/session';

export const dynamic = 'force-dynamic';

const POINTS = [
  'Every fill, every market — NSE, BSE, US, FX and crypto',
  'P&L you can trust: exact decimal math, never floats',
  'Review, tag and replay your trades to find your edge',
];

export default async function AuthLayout({ children }: { children: ReactNode }) {
  if (await getCurrentUser()) redirect('/dashboard');

  return (
    <div className="grid min-h-dvh lg:grid-cols-[1.05fr_1fr]">
      <aside className="relative hidden overflow-hidden border-r border-border bg-background lg:flex lg:flex-col lg:justify-between lg:p-12">
        {/* Ambient violet glow on the OLED canvas. */}
        <div
          aria-hidden="true"
          className="animate-float pointer-events-none absolute -top-1/4 -left-1/4 h-[80%] w-[90%] rounded-full bg-[radial-gradient(closest-side,var(--glow),transparent)] blur-2xl"
        />
        <div
          aria-hidden="true"
          className="animate-float pointer-events-none absolute right-[-20%] bottom-[-25%] h-[70%] w-[70%] rounded-full bg-[radial-gradient(closest-side,color-mix(in_oklch,var(--accent)_22%,transparent),transparent)] blur-3xl [animation-delay:-4s]"
        />
        <Logo />
        <div className="relative max-w-md">
          <CandleArt />
          <h2 className="mt-10 text-3xl leading-tight font-semibold tracking-tight">
            Your trading, <span className="text-accent">in focus.</span>
          </h2>
          <ul className="stagger mt-6 flex flex-col gap-3 text-sm text-muted">
            {POINTS.map((p) => (
              <li key={p} className="flex items-start gap-3">
                <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-accent shadow-[0_0_10px_var(--accent)]" />
                {p}
              </li>
            ))}
          </ul>
        </div>
        <p className="relative text-xs text-muted">© TradeJournal</p>
      </aside>

      <main className="relative flex flex-col">
        <div className="flex items-center justify-between p-4 lg:justify-end">
          <span className="lg:hidden">
            <Logo />
          </span>
          <ThemeToggle />
        </div>
        <div className="flex flex-1 items-center justify-center px-4 pb-16">
          <div className="animate-enter w-full max-w-sm">{children}</div>
        </div>
      </main>
    </div>
  );
}

/** Decorative candlestick sparkline (original artwork). */
function CandleArt() {
  const candles = [
    [30, 52, 36, 48, 1],
    [44, 62, 48, 58, 1],
    [50, 66, 54, 52, 0],
    [40, 58, 50, 44, 0],
    [42, 70, 46, 66, 1],
    [60, 84, 64, 80, 1],
    [70, 88, 78, 74, 0],
    [72, 98, 76, 94, 1],
  ] as const;
  return (
    <svg viewBox="0 0 200 110" className="h-32 w-auto" aria-hidden="true">
      {candles.map(([low, high, open, close, up], i) => {
        const x = 14 + i * 24;
        const top = 110 - Math.max(open, close);
        const h = Math.max(2, Math.abs(close - open));
        return (
          <g key={i} className="animate-enter" style={{ animationDelay: `${i * 70}ms` }}>
            <line
              x1={x}
              x2={x}
              y1={110 - high}
              y2={110 - low}
              stroke="currentColor"
              className={up ? 'text-accent' : 'text-muted/60'}
              strokeWidth="1.5"
            />
            <rect
              x={x - 6}
              y={top}
              width="12"
              height={h}
              rx="2"
              className={up ? 'fill-accent' : 'fill-surface-raised stroke-muted/60'}
            />
          </g>
        );
      })}
    </svg>
  );
}
