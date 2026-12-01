'use client';

import { Button, Result } from 'antd';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { siteConfig } from '@/features/site/config';

/**
 * Shared 403 screen. Rendered by `/forbidden` (and available to any guard that
 * prefers a page over a redirect) so an access denial always looks the same.
 */
export function ForbiddenPage() {
  const t = useTranslations('errors');

  return (
    <div className="flex min-h-dvh items-center justify-center p-6">
      <Result
        status="403"
        title={t('forbidden.title')}
        subTitle={t('forbidden.description')}
        extra={
          <div className="flex flex-wrap items-center justify-center gap-2">
            <Link href="/dashboard">
              <Button color="primary" variant="solid">
                {t('goToDashboard')}
              </Button>
            </Link>
            <a href={siteConfig.links.support}>
              <Button>{t('requestAccess')}</Button>
            </a>
          </div>
        }
      />
    </div>
  );
}
