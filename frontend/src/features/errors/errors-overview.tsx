'use client';

import { Card, Typography } from 'antd';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { PageHeader } from '@/components/shared/page-header';

/** The demo screens, in the order they appear in the rail. */
const ERROR_PAGES = [
  { href: '/errors/400', navKey: 'error400', descKey: 'pages.400' },
  { href: '/errors/403', navKey: 'error403', descKey: 'pages.403' },
  { href: '/errors/404', navKey: 'error404', descKey: 'pages.404' },
  { href: '/errors/500', navKey: 'error500', descKey: 'pages.500' },
] as const;

/**
 * Landing page for the rail's "Error pages" group: a card per shared error
 * screen, so every demo is one click away without expanding the submenu.
 */
export function ErrorsOverview() {
  const t = useTranslations('errors');
  const tNav = useTranslations('nav');

  return (
    <>
      <PageHeader title={t('pages.title')} description={t('pages.intro')} />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {ERROR_PAGES.map((page) => (
          <Link key={page.href} href={page.href} className="block">
            <Card hoverable>
              <Typography.Title level={4} className="!mb-1">
                {tNav(page.navKey)}
              </Typography.Title>
              <Typography.Paragraph type="secondary" className="!mb-0">
                {t(page.descKey)}
              </Typography.Paragraph>
            </Card>
          </Link>
        ))}
      </div>
    </>
  );
}
