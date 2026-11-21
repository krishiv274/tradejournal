'use client';

import type { Me } from '@tradejournal/shared';
import { Menu, PanelLeftClose, PanelLeftOpen, X } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { ApiStatus } from '@/components/api-status';
import { Logo } from '@/components/logo';
import { Sidebar, SidebarNav } from '@/components/sidebar';
import { ThemeSync } from '@/components/theme-sync';
import { ThemeToggle } from '@/components/theme-toggle';
import { Button } from '@/components/ui/button';
import { UserMenu } from '@/components/user-menu';
import { useMe } from '@/lib/queries';
import { useLocalFlag } from '@/lib/use-local-flag';

export function AppShell({ me, children }: { me: Me; children: ReactNode }) {
  // Seed the client cache with the server-fetched user: no loading flash.
  useMe(me);
  const [collapsed, setCollapsed] = useLocalFlag('tj-sidebar-collapsed');
  const [drawerOpen, setDrawerOpen] = useState(false);

  return (
    <div className="flex min-h-dvh">
      <ThemeSync />
      <Sidebar collapsed={collapsed} />

      {drawerOpen && (
        <div
          className="fixed inset-0 z-40 md:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Navigation"
        >
          <button
            type="button"
            className="animate-fade absolute inset-0 bg-overlay backdrop-blur-sm"
            aria-label="Close navigation"
            onClick={() => setDrawerOpen(false)}
          />
          <div
            data-testid="mobile-drawer"
            className="animate-slide-in absolute inset-y-0 left-0 w-72 overflow-y-auto border-r border-border bg-background"
          >
            <div className="flex h-16 items-center justify-between px-4">
              <Logo />
              <Button
                variant="ghost"
                size="icon"
                aria-label="Close navigation"
                onClick={() => setDrawerOpen(false)}
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </Button>
            </div>
            <SidebarNav onNavigate={() => setDrawerOpen(false)} />
          </div>
        </div>
      )}

      <div className="relative flex min-w-0 flex-1 flex-col">
        {/* Faint violet aurora at the top of the canvas; OLED black everywhere else. */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-72 bg-[radial-gradient(60%_100%_at_50%_0%,var(--glow),transparent)] opacity-60"
        />
        <header
          data-testid="topbar"
          className="sticky top-0 z-30 flex h-16 items-center gap-2 border-b border-border/60 bg-background/70 px-4 backdrop-blur-xl md:px-6"
        >
          <Button
            variant="ghost"
            size="icon"
            className="md:hidden"
            aria-label="Open navigation"
            onClick={() => setDrawerOpen(true)}
          >
            <Menu className="h-4 w-4" aria-hidden="true" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="hidden md:inline-flex"
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            aria-pressed={collapsed}
            data-testid="sidebar-toggle"
            onClick={() => setCollapsed(!collapsed)}
          >
            {collapsed ? (
              <PanelLeftOpen className="h-4 w-4" aria-hidden="true" />
            ) : (
              <PanelLeftClose className="h-4 w-4" aria-hidden="true" />
            )}
          </Button>
          <div className="md:hidden">
            <Logo />
          </div>
          <div className="ml-auto flex items-center gap-2 sm:gap-3">
            <ApiStatus />
            <ThemeToggle />
            <UserMenu />
          </div>
        </header>
        <main className="relative flex-1 px-4 py-8 md:px-8">{children}</main>
      </div>
    </div>
  );
}
