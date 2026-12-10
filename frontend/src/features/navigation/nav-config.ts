import type { AuthPermission } from '@/features/auth/rbac/permissions';

export type NavIconKey =
  | 'dashboard'
  | 'exams'
  | 'newExam'
  | 'scanner'
  | 'settings'
  | 'profile'
  | 'appearance'
  | 'security'
  | 'organization'
  | 'documentation';

export interface NavItem {
  id: string;
  href: string;
  labelKey: string;
  icon?: NavIconKey;
  permission?: AuthPermission;
  external?: boolean;
  children?: NavItem[];
}

export interface NavSection {
  id: string;
  labelKey: string;
  items: NavItem[];
}

export const NAV_SECTIONS: readonly NavSection[] = [
  {
    id: 'evaluation',
    labelKey: 'sections.evaluation',
    items: [
      {
        id: 'dashboard',
        href: '/dashboard',
        labelKey: 'dashboard',
        icon: 'dashboard',
      },
      {
        id: 'exams',
        href: '/exams',
        labelKey: 'exams',
        icon: 'exams',
      },
      {
        id: 'new-exam',
        href: '/exams/new',
        labelKey: 'newExam',
        icon: 'newExam',
      },
      {
        id: 'scanner',
        href: '/scanner',
        labelKey: 'scanner',
        icon: 'scanner',
      },
    ],
  },
  {
    id: 'account',
    labelKey: 'sections.account',
    items: [
      {
        id: 'settings',
        href: '/settings',
        labelKey: 'settings',
        icon: 'settings',
        children: [
          {
            id: 'settings-profile',
            href: '/settings/profile',
            labelKey: 'profile',
            icon: 'profile',
          },
          {
            id: 'settings-appearance',
            href: '/settings/appearance',
            labelKey: 'appearance',
            icon: 'appearance',
          },
          {
            id: 'settings-security',
            href: '/settings/security',
            labelKey: 'security',
            icon: 'security',
          },
          {
            id: 'settings-organization',
            href: '/settings/organization',
            labelKey: 'organization',
            icon: 'organization',
            permission: 'settings.manage',
          },
        ],
      },
    ],
  },
] as const;

type PermissionCheck = (permission: AuthPermission) => boolean;

function isAllowed(item: NavItem, allows: PermissionCheck): boolean {
  return !item.permission || allows(item.permission);
}

export function filterNavSections(
  sections: readonly NavSection[],
  allows: PermissionCheck,
): NavSection[] {
  return sections
    .map((section) => {
      const items = section.items
        .filter((item) => isAllowed(item, allows))
        .map((item) => {
          if (!item.children) return item;
          const children = item.children.filter((child) =>
            isAllowed(child, allows),
          );
          return { ...item, children };
        })
        .filter((item) => !item.children || item.children.length > 0);
      return { ...section, items };
    })
    .filter((section) => section.items.length > 0);
}

export function isPathActive(href: string, pathname: string): boolean {
  if (href === '/') return pathname === '/';
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function flattenNavItems(sections: readonly NavSection[]): NavItem[] {
  return sections.flatMap((section) =>
    section.items.flatMap((item) =>
      item.children && item.children.length > 0 ? item.children : [item],
    ),
  );
}

export function findNavItemByPath(
  pathname: string,
  sections: readonly NavSection[] = NAV_SECTIONS,
): NavItem | undefined {
  let match: NavItem | undefined;
  for (const item of flattenNavItems(sections)) {
    if (isPathActive(item.href, pathname)) {
      if (!match || item.href.length > match.href.length) match = item;
    }
  }
  return match;
}

export function findNavSectionByPath(
  pathname: string,
  sections: readonly NavSection[] = NAV_SECTIONS,
): NavSection | undefined {
  return sections.find((section) =>
    section.items.some(
      (item) =>
        isPathActive(item.href, pathname) ||
        item.children?.some((child) => isPathActive(child.href, pathname)),
    ),
  );
}

export function buildBreadcrumbTrail(
  pathname: string,
  sections: readonly NavSection[] = NAV_SECTIONS,
): { labelKey: string; href?: string }[] {
  const trail: { labelKey: string; href?: string }[] = [];
  const section = findNavSectionByPath(pathname, sections);
  if (section) trail.push({ labelKey: section.labelKey });

  for (const item of section?.items ?? []) {
    if (item.children?.length) {
      const child = item.children.find((entry) =>
        isPathActive(entry.href, pathname),
      );
      if (child) {
        trail.push({ labelKey: item.labelKey, href: item.href });
        trail.push({ labelKey: child.labelKey, href: child.href });
        return trail;
      }
    }
    if (isPathActive(item.href, pathname)) {
      trail.push({ labelKey: item.labelKey, href: item.href });
      return trail;
    }
  }

  return trail;
}
