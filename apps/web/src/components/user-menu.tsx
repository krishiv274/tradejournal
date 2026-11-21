'use client';

import { useQueryClient } from '@tanstack/react-query';
import { LogOut, Settings, Wallet } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { Menu, MenuItem } from '@/components/ui/menu';
import { authClient } from '@/lib/auth-client';
import { initials } from '@/lib/format';
import { useMe } from '@/lib/queries';

export function UserMenu() {
  const { data: me } = useMe();
  const router = useRouter();
  const qc = useQueryClient();
  if (!me) return null;

  async function logout() {
    await authClient.signOut();
    qc.clear();
    router.replace('/login');
    router.refresh();
  }

  return (
    <Menu
      trigger={(props) => (
        <button
          type="button"
          {...props}
          aria-label="Account menu"
          data-testid="user-menu"
          className="flex h-9 w-9 items-center justify-center rounded-full bg-accent-soft text-xs font-semibold text-accent-strong ring-1 ring-accent/30 outline-none hover:ring-accent/70 hover:shadow-[0_0_18px_var(--glow)] focus-visible:ring-2 focus-visible:ring-ring"
        >
          {initials(me.name)}
        </button>
      )}
    >
      {(close) => (
        <>
          <div className="px-2.5 pt-1.5 pb-2.5">
            <p className="truncate text-sm font-medium">{me.name}</p>
            <p className="truncate text-xs text-muted">{me.email}</p>
          </div>
          <div className="my-1 h-px bg-border" />
          <MenuItem
            onSelect={() => {
              close();
              router.push('/settings/accounts');
            }}
          >
            <Wallet className="h-4 w-4 text-muted" aria-hidden="true" /> Accounts
          </MenuItem>
          <MenuItem
            onSelect={() => {
              close();
              router.push('/settings/profile');
            }}
          >
            <Settings className="h-4 w-4 text-muted" aria-hidden="true" /> Settings
          </MenuItem>
          <div className="my-1 h-px bg-border" />
          <MenuItem tone="danger" onSelect={() => void logout()}>
            <LogOut className="h-4 w-4" aria-hidden="true" /> Log out
          </MenuItem>
        </>
      )}
    </Menu>
  );
}
