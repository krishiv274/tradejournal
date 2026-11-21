'use client';

import { ThemeProvider as NextThemesProvider } from 'next-themes';
import type { ReactNode } from 'react';

/** Dark (OLED black + violet) is the default; transitions stay on so theme changes fade. */
export function ThemeProvider({ children }: { children: ReactNode }) {
  return (
    <NextThemesProvider attribute="class" defaultTheme="dark" enableSystem storageKey="tj-theme">
      {children}
    </NextThemesProvider>
  );
}
