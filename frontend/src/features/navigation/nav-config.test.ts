import { describe, expect, it } from 'vitest';
import ar from '../../../messages/ar.json';
import en from '../../../messages/en.json';
import fr from '../../../messages/fr.json';
import {
  NAV_SECTIONS,
  buildBreadcrumbTrail,
  filterNavSections,
  findNavItemByPath,
  flattenNavItems,
  isPathActive,
  type NavSection,
} from './nav-config';
import type { AuthPermission } from '@/features/auth/rbac/permissions';

const allowsAll = () => true;

/** Locale catalogs must stay in lockstep; French is the typed source of truth. */
const CATALOGS = { fr, en, ar } as const;

function resolveKey(catalog: unknown, key: string): unknown {
  return key
    .split('.')
    .reduce<unknown>(
      (node, segment) =>
        node && typeof node === 'object'
          ? (node as Record<string, unknown>)[segment]
          : undefined,
      catalog,
    );
}

describe('isPathActive', () => {
  it('matches the exact path and its descendants', () => {
    expect(isPathActive('/exams', '/exams')).toBe(true);
    expect(isPathActive('/exams', '/exams/42')).toBe(true);
    expect(isPathActive('/exams', '/exams-archive')).toBe(false);
  });

  it('treats / as an exact match only', () => {
    expect(isPathActive('/', '/')).toBe(true);
    expect(isPathActive('/', '/exams')).toBe(false);
  });
});

describe('filterNavSections', () => {
  it('returns every section when all permissions are held', () => {
    expect(filterNavSections(NAV_SECTIONS, allowsAll)).toEqual([
      ...NAV_SECTIONS,
    ]);
  });

  it('drops items the user cannot access', () => {
    const sections = filterNavSections(NAV_SECTIONS, () => false);
    const hrefs = flattenNavItems(sections).map((item) => item.href);

    expect(hrefs).toContain('/exams');
    expect(hrefs).toContain('/settings/profile');
    expect(hrefs).not.toContain('/settings/organization');
  });

  it('removes empty sections entirely', () => {
    const custom: NavSection[] = [
      {
        id: 'empty_sec',
        labelKey: 'sections.evaluation',
        items: [
          {
            id: 'restricted',
            href: '/restricted',
            labelKey: 'restricted',
            permission: 'settings.manage',
          },
        ],
      },
    ];
    const sections = filterNavSections(custom, () => false);
    expect(sections).toHaveLength(0);
  });

  it('recursively filters children and drops a parent left with none', () => {
    const custom: NavSection[] = [
      {
        id: 'account',
        labelKey: 'sections.account',
        items: [
          {
            id: 'settings',
            href: '/settings',
            labelKey: 'settings',
            children: [
              { id: 'profile', href: '/settings/profile', labelKey: 'profile' },
              {
                id: 'organization',
                href: '/settings/organization',
                labelKey: 'organization',
                permission: 'settings.manage',
              },
            ],
          },
        ],
      },
    ];

    const filtered = filterNavSections(custom, () => false);
    expect(filtered).toHaveLength(1);
    expect(filtered[0]?.items[0]?.children?.map((child) => child.id)).toEqual([
      'profile',
    ]);
  });

  it('keeps a section when only some items survive', () => {
    const allows = (permission: AuthPermission) =>
      permission === 'settings.manage';

    const sections = filterNavSections(NAV_SECTIONS, allows);
    const account = sections.find((section) => section.id === 'account');
    expect(account?.items[0]?.children?.map((child) => child.href)).toContain(
      '/settings/profile',
    );
    expect(account?.items[0]?.children?.map((child) => child.href)).not.toContain(
      '/settings/organization',
    );
  });
});

describe('flattenNavItems', () => {
  it('flattens nested items to their leaf entries', () => {
    const items = flattenNavItems(NAV_SECTIONS);
    const hrefs = items.map((item) => item.href);
    expect(hrefs).toContain('/settings/profile');
    expect(hrefs).not.toContain('/settings');
  });
});

describe('findNavItemByPath', () => {
  it('finds the most specific item for a nested path', () => {
    expect(findNavItemByPath('/settings/security')?.href).toBe(
      '/settings/security',
    );
  });

  it('returns undefined for an unknown path', () => {
    expect(findNavItemByPath('/nope')).toBeUndefined();
  });
});

describe('buildBreadcrumbTrail', () => {
  it('builds section → parent → child for a nested page', () => {
    const trail = buildBreadcrumbTrail('/settings/security');
    expect(trail.map((entry) => entry.labelKey)).toEqual([
      'sections.account',
      'settings',
      'security',
    ]);
  });

  it('builds section → item for a top-level page', () => {
    const trail = buildBreadcrumbTrail('/exams');
    expect(trail.map((entry) => entry.labelKey)).toEqual([
      'sections.evaluation',
      'exams',
    ]);
  });

  it('returns an empty trail for an unknown path', () => {
    expect(buildBreadcrumbTrail('/unknown')).toEqual([]);
  });
});

describe('nav label contract', () => {
  it('every navigation labelKey resolves in all three locales', () => {
    const keys = NAV_SECTIONS.flatMap((section) => [
      section.labelKey,
      ...section.items.flatMap((item) => [
        item.labelKey,
        ...(item.children?.map((child) => child.labelKey) ?? []),
      ]),
    ]);

    for (const [locale, catalog] of Object.entries(CATALOGS)) {
      for (const key of keys) {
        expect(
          resolveKey(catalog.nav, key),
          `Missing ${key} in ${locale}`,
        ).toBeDefined();
      }
    }
  });
});
