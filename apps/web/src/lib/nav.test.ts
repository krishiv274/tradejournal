import { describe, expect, it } from 'vitest';
import { NAV_GROUPS, NAV_ITEMS, findNavItem, hrefFor } from './nav';

describe('navigation config', () => {
  it('has unique slugs', () => {
    const slugs = NAV_ITEMS.map((i) => i.slug);
    expect(new Set(slugs).size).toBe(slugs.length);
  });

  it('uses URL-safe slugs', () => {
    for (const item of NAV_ITEMS) expect(item.slug).toMatch(/^[a-z][a-z0-9-]*$/);
  });

  it('maps every section to a roadmap phase 1-15', () => {
    for (const item of NAV_ITEMS) {
      expect(item.phase).toBeGreaterThanOrEqual(1);
      expect(item.phase).toBeLessThanOrEqual(15);
    }
  });

  it('has no empty groups', () => {
    for (const group of NAV_GROUPS) expect(group.items.length).toBeGreaterThan(0);
  });

  it('finds items by slug and builds hrefs', () => {
    const item = findNavItem('dashboard');
    expect(item?.label).toBe('Dashboard');
    expect(item && hrefFor(item)).toBe('/dashboard');
    expect(findNavItem('nope')).toBeUndefined();
  });
});
