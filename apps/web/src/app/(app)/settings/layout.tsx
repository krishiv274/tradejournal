import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { SettingsTabs } from './tabs';

export const metadata: Metadata = { title: 'Settings' };

export default function SettingsLayout({ children }: { children: ReactNode }) {
  return (
    <div className="mx-auto max-w-5xl">
      <h1 className="text-2xl font-semibold tracking-tight md:text-3xl">Settings</h1>
      <p className="mt-1 text-sm text-muted">Your profile, preferences and trading accounts.</p>
      <SettingsTabs />
      <div className="mt-8">{children}</div>
    </div>
  );
}
