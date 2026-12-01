'use client';

import { useTranslations } from 'next-intl';
import { LoadingState } from '@/components/shared/feedback';

/** Root-level loading fallback shown while a route segment streams in. */
export default function Loading() {
  const t = useTranslations('common');

  return (
    <div className="flex min-h-dvh items-center justify-center">
      <LoadingState fullHeight label={t('loading')} />
    </div>
  );
}
