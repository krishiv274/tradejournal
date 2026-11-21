/**
 * Single source of truth for app navigation. Sections not built yet render a
 * placeholder naming the phase that delivers them, so the shell reflects the
 * roadmap from day one.
 */
export type NavIcon =
  | 'dashboard'
  | 'journal'
  | 'trades'
  | 'import'
  | 'notebook'
  | 'reports'
  | 'strategies'
  | 'progress'
  | 'replay'
  | 'backtesting'
  | 'ai'
  | 'prop'
  | 'spaces'
  | 'learn'
  | 'settings';

export interface NavItem {
  slug: string;
  label: string;
  icon: NavIcon;
  phase: number;
  description: string;
  /** Has its own route (not the generic "coming in Phase N" placeholder). */
  dedicatedRoute?: true;
}

export interface NavGroup {
  label: string;
  items: NavItem[];
}

export const NAV_GROUPS: NavGroup[] = [
  {
    label: 'Journal',
    items: [
      {
        slug: 'dashboard',
        label: 'Dashboard',
        icon: 'dashboard',
        phase: 4,
        description: 'KPIs, P&L calendar and equity curve at a glance.',
        dedicatedRoute: true,
      },
      {
        slug: 'journal',
        label: 'Daily Journal',
        icon: 'journal',
        phase: 6,
        description: 'Day-by-day review with notes, mood and stats.',
      },
      {
        slug: 'trades',
        label: 'Trades',
        icon: 'trades',
        phase: 5,
        description: 'Every trade, filterable, taggable and exportable.',
      },
      {
        slug: 'import',
        label: 'Import',
        icon: 'import',
        phase: 3,
        description: 'Upload broker files, add trades by hand and manage executions.',
        dedicatedRoute: true,
      },
      {
        slug: 'notebook',
        label: 'Notebook',
        icon: 'notebook',
        phase: 9,
        description: 'Rich notes, plans and recaps with live stats.',
      },
    ],
  },
  {
    label: 'Analyze',
    items: [
      {
        slug: 'reports',
        label: 'Reports',
        icon: 'reports',
        phase: 7,
        description: 'Slice performance by any dimension.',
      },
      {
        slug: 'strategies',
        label: 'Strategies',
        icon: 'strategies',
        phase: 8,
        description: 'Playbooks with rules and adherence tracking.',
      },
      {
        slug: 'progress',
        label: 'Progress',
        icon: 'progress',
        phase: 8,
        description: 'Daily rules and follow-rate over time.',
      },
      {
        slug: 'ai',
        label: 'Edge AI',
        icon: 'ai',
        phase: 12,
        description: 'Ask questions about your own trading data.',
      },
    ],
  },
  {
    label: 'Practice',
    items: [
      {
        slug: 'replay',
        label: 'Replay',
        icon: 'replay',
        phase: 10,
        description: 'Replay real trades and full sessions on the chart.',
      },
      {
        slug: 'backtesting',
        label: 'Backtesting',
        icon: 'backtesting',
        phase: 11,
        description: 'Manual and automated strategy testing.',
      },
    ],
  },
  {
    label: 'More',
    items: [
      {
        slug: 'prop',
        label: 'Prop Firms',
        icon: 'prop',
        phase: 13,
        description: 'Evaluation rules, drawdown limits and payouts.',
      },
      {
        slug: 'spaces',
        label: 'Spaces',
        icon: 'spaces',
        phase: 14,
        description: 'Share progress with a mentor or students.',
      },
      {
        slug: 'learn',
        label: 'Learn',
        icon: 'learn',
        phase: 14,
        description: 'Courses on risk, psychology and technique.',
      },
      {
        slug: 'settings',
        label: 'Settings',
        icon: 'settings',
        phase: 1,
        description: 'Profile, accounts, currency and time zone.',
        dedicatedRoute: true,
      },
    ],
  },
];

export const NAV_ITEMS: NavItem[] = NAV_GROUPS.flatMap((g) => g.items);

/** Sections still rendered by the generic placeholder page. */
export const PLACEHOLDER_ITEMS: NavItem[] = NAV_ITEMS.filter((i) => !i.dedicatedRoute);

export function findNavItem(slug: string): NavItem | undefined {
  return NAV_ITEMS.find((i) => i.slug === slug);
}

export function hrefFor(item: NavItem): string {
  return `/${item.slug}`;
}
