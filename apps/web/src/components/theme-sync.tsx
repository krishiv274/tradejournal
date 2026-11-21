'use client';

import { useTheme } from 'next-themes';
import { useEffect, useRef } from 'react';
import { useMe } from '@/lib/queries';

/**
 * Applies the signed-in user's saved theme once per session load, so the
 * preference follows them across browsers. Later changes come from the
 * toggle / settings, which update both the account and next-themes.
 */
export function ThemeSync() {
  const { data: me } = useMe();
  const { setTheme } = useTheme();
  const applied = useRef(false);
  useEffect(() => {
    if (!me || applied.current) return;
    applied.current = true;
    setTheme(me.theme.toLowerCase());
  }, [me, setTheme]);
  return null;
}
