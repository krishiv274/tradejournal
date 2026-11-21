import {
  BookMarked,
  CalendarDays,
  ChartColumn,
  FlaskConical,
  GraduationCap,
  LayoutDashboard,
  List,
  NotebookPen,
  Play,
  Settings,
  Sparkles,
  Target,
  Trophy,
  Upload,
  Users,
  type LucideIcon,
} from 'lucide-react';
import type { NavIcon as NavIconName } from '@/lib/nav';

const ICONS: Record<NavIconName, LucideIcon> = {
  dashboard: LayoutDashboard,
  journal: CalendarDays,
  trades: List,
  import: Upload,
  notebook: NotebookPen,
  reports: ChartColumn,
  strategies: BookMarked,
  progress: Target,
  replay: Play,
  backtesting: FlaskConical,
  ai: Sparkles,
  prop: Trophy,
  spaces: Users,
  learn: GraduationCap,
  settings: Settings,
};

export function NavIcon({ name, className }: { name: NavIconName; className?: string }) {
  const Icon = ICONS[name];
  return <Icon className={className} aria-hidden="true" />;
}
