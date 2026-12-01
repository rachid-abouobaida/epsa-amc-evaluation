'use client';

import { HomeOutlined } from '@ant-design/icons';
import { Breadcrumb } from 'antd';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { buildBreadcrumbTrail } from '@/features/navigation/nav-config';

/**
 * Derives the trail from the navigation config, not from URL segments, so
 * labels stay translated and unknown segments never render as raw slugs.
 */
export function Breadcrumbs() {
  const t = useTranslations('nav');
  const tApp = useTranslations('app');
  const pathname = usePathname() ?? '/dashboard';
  const trail = buildBreadcrumbTrail(pathname);

  const items = [
    {
      title: (
        <Link href="/dashboard" aria-label={tApp('breadcrumbHome')}>
          <HomeOutlined />
        </Link>
      ),
    },
    ...trail.map((entry) => ({
      title: entry.href ? (
        <Link href={entry.href}>
          {t(entry.labelKey as Parameters<typeof t>[0])}
        </Link>
      ) : (
        t(entry.labelKey as Parameters<typeof t>[0])
      ),
    })),
  ];

  return <Breadcrumb items={items} className="!text-xs" />;
}
