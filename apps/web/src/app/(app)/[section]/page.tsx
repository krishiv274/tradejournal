import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { NavIcon } from '@/components/nav-icon';
import { PLACEHOLDER_ITEMS, findNavItem } from '@/lib/nav';

// Only known sections exist; anything else is a 404.
export const dynamicParams = false;

export function generateStaticParams() {
  return PLACEHOLDER_ITEMS.map((item) => ({ section: item.slug }));
}

export async function generateMetadata({ params }: PageProps<'/[section]'>): Promise<Metadata> {
  const { section } = await params;
  return { title: findNavItem(section)?.label ?? 'Not found' };
}

export default async function SectionPage({ params }: PageProps<'/[section]'>) {
  const { section } = await params;
  const item = findNavItem(section);
  if (!item || item.dedicatedRoute) notFound();

  return (
    <div className="mx-auto max-w-5xl">
      <h1 className="text-2xl font-semibold tracking-tight">{item.label}</h1>
      <p className="mt-1 text-sm text-muted">{item.description}</p>

      <section
        data-testid="coming-soon"
        className="mt-8 flex flex-col items-center gap-3 rounded-xl border border-dashed border-border bg-surface px-6 py-16 text-center"
      >
        <span className="rounded-full bg-accent-soft p-3 text-accent">
          <NavIcon name={item.icon} className="h-6 w-6" />
        </span>
        <p className="font-medium">Coming in Phase {item.phase}</p>
        <p className="max-w-md text-sm text-muted">
          This section is part of the TradeJournal roadmap and will be built in a later phase.
        </p>
      </section>
    </div>
  );
}
