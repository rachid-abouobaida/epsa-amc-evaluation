'use client';

import { Button } from 'antd';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useEffect } from 'react';
import { ErrorState } from '@/components/shared/feedback';

interface AppGroupErrorProps {
  error: Error & { digest?: string };
  reset: () => void;
}

/**
 * Error boundary for the authenticated console.
 *
 * The root `src/app/error.tsx` replaces the whole page; this one is scoped to
 * `(app)/layout.tsx`, so it renders *inside* `AppShell` — the rail, topbar and
 * breadcrumbs survive while a single screen fails. Next.js walks up from the
 * failing segment, so most render errors land here and only layout-level
 * failures fall through to the root boundary.
 */
export default function AppGroupError({ error, reset }: AppGroupErrorProps) {
  const t = useTranslations('errors');
  const tCommon = useTranslations('common');

  useEffect(() => {
    if (process.env.NODE_ENV !== 'production') {
      console.error(error);
    }
  }, [error]);

  return (
    <ErrorState
      status="500"
      title={t('serverError.title')}
      description={t('serverError.description')}
      onRetry={reset}
      retryLabel={tCommon('retry')}
      extra={
        <Link href="/dashboard">
          <Button>{t('goToDashboard')}</Button>
        </Link>
      }
    />
  );
}
