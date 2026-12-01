import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { ErrorPage } from '@/features/errors/error-page';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('nav');

  return { title: t('error500') };
}

/** Shared 500 screen. A thrown render error is caught by `(app)/error.tsx`. */
export default async function Error500Page() {
  const t = await getTranslations('errors.pages');

  return <ErrorPage status="500" code="500" description={t('500')} />;
}
