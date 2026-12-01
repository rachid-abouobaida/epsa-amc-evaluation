'use client';

import { Button } from 'antd';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { ErrorState } from '@/components/shared/feedback';

/**
 * Global 404. A client component so it can use antd and the `useTranslations`
 * hook (the root layout's providers are ancestors of this segment).
 */
export default function NotFound() {
  const t = useTranslations('errors');

  return (
    <div className="flex min-h-dvh items-center justify-center p-6">
      <ErrorState
        status="404"
        title={t('notFound.title')}
        description={t('notFound.description')}
        extra={
          <Link href="/">
            <Button>{t('goHome')}</Button>
          </Link>
        }
      />
    </div>
  );
}
