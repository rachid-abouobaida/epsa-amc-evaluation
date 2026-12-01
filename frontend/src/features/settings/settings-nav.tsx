'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useMemo } from 'react';
import { NAV_SECTIONS, isPathActive } from '@/features/navigation/nav-config';
import { navIcon } from '@/components/layout/nav-icons';
import { cn } from '@/libs/utils';

/**
 * Secondary navigation for `/settings`. It reuses the settings entries from the
 * navigation config, so the sidebar and this strip can never disagree about
 * which pages exist.
 */
export function SettingsNav() {
  const t = useTranslations('nav');
  const pathname = usePathname() ?? '';

  const items = useMemo(() => {
    const settings = NAV_SECTIONS.flatMap((section) => section.items).find(
      (item) => item.id === 'settings',
    );
    return settings?.children ?? [];
  }, []);

  return (
    <nav
      aria-label={t('settings')}
      className="mb-5 flex gap-1 overflow-x-auto border-b border-black/6 pb-px dark:border-white/8"
    >
      {items.map((item) => {
        const active = isPathActive(item.href, pathname);
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? 'page' : undefined}
            className={cn(
              'flex items-center gap-2 border-b-2 px-3 py-2 text-sm whitespace-nowrap transition-colors',
              active
                ? 'border-[var(--accent)] font-medium text-[var(--accent)]'
                : 'border-transparent text-black/55 hover:text-black/80 dark:text-white/55 dark:hover:text-white/80',
            )}
          >
            <span className="flex size-4 items-center justify-center">
              {navIcon(item.icon)}
            </span>
            {t(item.labelKey as Parameters<typeof t>[0])}
          </Link>
        );
      })}
    </nav>
  );
}
