'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { NavIcon } from '@/components/nav-icon';
import { Logo } from '@/components/logo';
import { NAV_GROUPS, hrefFor } from '@/lib/nav';
import { cn } from '@/lib/utils';

export function SidebarNav({
  collapsed = false,
  onNavigate,
}: {
  collapsed?: boolean;
  onNavigate?: () => void;
}) {
  const pathname = usePathname();

  return (
    <nav aria-label="Main" className="flex flex-col gap-6 px-3 py-4">
      {NAV_GROUPS.map((group) => (
        <div key={group.label}>
          {!collapsed && (
            <p className="px-3 pb-2 text-[10px] font-semibold tracking-[0.14em] text-muted/80 uppercase">
              {group.label}
            </p>
          )}
          <ul className="flex flex-col gap-0.5">
            {group.items.map((item) => {
              const href = hrefFor(item);
              const active = pathname === href || pathname.startsWith(`${href}/`);
              return (
                <li key={item.slug}>
                  <Link
                    href={href}
                    onClick={onNavigate}
                    aria-current={active ? 'page' : undefined}
                    title={collapsed ? item.label : undefined}
                    className={cn(
                      'group relative flex items-center gap-3 rounded-lg px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring',
                      collapsed && 'justify-center px-0',
                      active
                        ? 'bg-accent-soft/70 font-medium text-foreground'
                        : 'text-muted hover:bg-surface-raised hover:text-foreground',
                    )}
                  >
                    {/* Glowing rail marks the active page. */}
                    <span
                      aria-hidden="true"
                      className={cn(
                        'absolute top-1/2 left-0 h-5 w-[3px] -translate-y-1/2 rounded-full bg-accent shadow-[0_0_12px_var(--accent)] transition-[opacity,transform] duration-300',
                        active ? 'scale-y-100 opacity-100' : 'scale-y-0 opacity-0',
                      )}
                    />
                    <NavIcon
                      name={item.icon}
                      className={cn(
                        'h-4 w-4 shrink-0 transition-transform duration-200 group-hover:scale-110',
                        active && 'text-accent',
                      )}
                    />
                    {collapsed ? <span className="sr-only">{item.label}</span> : item.label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}

export function Sidebar({ collapsed }: { collapsed: boolean }) {
  return (
    <aside
      data-testid="sidebar"
      data-collapsed={collapsed}
      className={cn(
        'sticky top-0 hidden h-dvh shrink-0 overflow-x-hidden overflow-y-auto border-r border-border/60 bg-background transition-[width] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] md:block',
        collapsed ? 'w-[68px]' : 'w-64',
      )}
    >
      <div className={cn('flex h-16 items-center px-5', collapsed && 'justify-center px-0')}>
        <Link href="/dashboard" aria-label="TradeJournal home">
          <Logo compact={collapsed} />
        </Link>
      </div>
      <SidebarNav collapsed={collapsed} />
    </aside>
  );
}
