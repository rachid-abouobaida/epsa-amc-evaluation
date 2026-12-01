'use client';

import { Menu, type MenuProps } from 'antd';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';
import {
  NAV_SECTIONS,
  filterNavSections,
  isPathActive,
} from '@/features/navigation/nav-config';
import { useAuth } from '@/features/auth/hooks/auth-provider';
import { SIDEBAR_INLINE_INDENT } from '@/features/theme/theme-tokens';
import { sectionAccent, sectionIcon } from './nav-icons';

/** One entry in `MenuProps['items']`; used to type the built tree. */
type MenuItem = NonNullable<NonNullable<MenuProps['items']>[number]>;

export interface SidebarNavProps {
  collapsed?: boolean;
  /** Called after a navigation — used to close the mobile drawer. */
  onNavigate?: () => void;
}

/**
 * Primary navigation, driven entirely by `nav-config.ts`.
 *
 * Sections render as antd menu *groups* (the uppercase headings); within them,
 * items with children become collapsible submenus and leaves become links. The
 * icons are tinted with their section hue so the rail reads as colour-coded
 * groups, and the active route is marked with a 3px bar + tinted pill (see
 * `shell.css`).
 *
 * Permission filtering happens here (hidden, not disabled); server-side guards
 * remain the real authority.
 */
export function SidebarNav({ collapsed = false, onNavigate }: SidebarNavProps) {
  const t = useTranslations('nav');
  const pathname = usePathname() ?? '/dashboard';
  const { hasPermission } = useAuth();
  // Section and item labels are stored as plain strings in the navigation
  // config, so the translator is used as a permissive `(key) => string`.
  const tv = t as (key: string) => string;

  const sections = useMemo(
    () => filterNavSections(NAV_SECTIONS, hasPermission),
    [hasPermission],
  );

  const activeHref = useMemo(() => {
    const candidates = sections
      .flatMap((section) =>
        section.items.flatMap((item) => [item, ...(item.children ?? [])]),
      )
      .map((item) => item.href)
      .filter((href) => isPathActive(href, pathname));
    // Longest match wins: `/settings/profile` over `/settings`.
    return candidates.sort((a, b) => b.length - a.length)[0];
  }, [sections, pathname]);

  const parentOfActive = useMemo(
    () =>
      sections
        .flatMap((section) => section.items)
        .find((item) =>
          item.children?.some((child) => child.href === activeHref),
        )?.href,
    [sections, activeHref],
  );

  const items = useMemo<MenuProps['items']>(
    () =>
      sections.map((section) => {
        const accent = sectionAccent(section.id);
        return {
          type: 'group' as const,
          key: section.id,
          label: tv(section.labelKey),
          children: section.items.map((item): MenuItem => {
            const icon = sectionIcon(item.icon, accent);
            if (item.children?.length) {
              return {
                key: item.href,
                icon,
                label: tv(item.labelKey),
                className:
                  item.href === parentOfActive
                    ? 'app-nav__group--active'
                    : undefined,
                children: item.children.map((child): MenuItem => ({
                  key: child.href,
                  label: <Link href={child.href}>{tv(child.labelKey)}</Link>,
                })),
              };
            }
            return {
              key: item.href,
              icon,
              label: <Link href={item.href}>{tv(item.labelKey)}</Link>,
            };
          }),
        };
      }),
    [sections, parentOfActive, tv],
  );

  /** Section title for the collapsed flyout panels. */
  const popupTitles = useMemo(() => {
    const map: Record<string, string> = {};
    for (const section of sections) {
      for (const item of section.items) {
        if (item.children?.length) map[item.href] = tv(section.labelKey);
      }
    }
    return map;
  }, [sections, tv]);

  const [openKeys, setOpenKeys] = useState<string[]>([]);

  // Keep the active branch expanded as the user navigates.
  useEffect(() => {
    if (!parentOfActive) return;
    setOpenKeys((previous) =>
      previous.includes(parentOfActive)
        ? previous
        : [...previous, parentOfActive],
    );
  }, [parentOfActive]);

  return (
    <Menu
      // The rail is painted entirely from the --rail-* palette (shell.css), so
      // antd's dark token set is used in both rail variants for consistency.
      theme="dark"
      mode="inline"
      inlineCollapsed={collapsed}
      inlineIndent={SIDEBAR_INLINE_INDENT}
      items={items}
      classNames={{ popup: { root: 'app-flyout' } }}
      selectedKeys={activeHref ? [activeHref] : []}
      // Collapsed, antd owns the hover-driven flyout state; expanded, we keep
      // the tree's open groups in React so they survive a collapse.
      openKeys={collapsed ? undefined : openKeys}
      onOpenChange={(keys) => {
        if (!collapsed) setOpenKeys(keys);
      }}
      onClick={() => onNavigate?.()}
      className="app-nav"
      style={{ borderInlineEnd: 0, background: 'transparent' }}
      popupRender={(node, { keys }) => {
        const title = popupTitles[keys[keys.length - 1] ?? ''];
        return (
          <div className="app-flyout__panel">
            {title ? <div className="app-flyout__title">{title}</div> : null}
            {node}
          </div>
        );
      }}
    />
  );
}
