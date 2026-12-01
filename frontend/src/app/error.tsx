'use client';

import { useTranslations } from 'next-intl';
import { useEffect } from 'react';
import { ErrorState } from '@/components/shared/feedback';

interface AppErrorProps {
  error: Error & { digest?: string };
  reset: () => void;
}

/**
 * Route-level error boundary.
 *
 * It renders *inside* the root layout, so the theme, locale and antd registry
 * are already available — meaning the failure screen looks like the rest of the
 * app. `global-error.tsx` covers the rarer case where the layout itself fails.
 */
export default function AppError({ error, reset }: AppErrorProps) {
  const t = useTranslations('errors');
  const tCommon = useTranslations('common');

  useEffect(() => {
    if (process.env.NODE_ENV !== 'production') {
      console.error(error);
    }
  }, [error]);

  return (
    <div className="flex min-h-dvh items-center justify-center p-6">
      <ErrorState
        status="500"
        title={t('serverError.title')}
        description={t('serverError.description')}
        onRetry={reset}
        retryLabel={tCommon('retry')}
      />
    </div>
  );
}
