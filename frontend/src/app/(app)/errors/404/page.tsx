import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { ErrorPage } from '@/features/errors/error-page';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('nav');

  return { title: t('error404') };
}

/** Shared 404 screen. An unmatched URL still falls through to the root 404. */
export default async function Error404Page() {
  const t = await getTranslations('errors.pages');

  return <ErrorPage status="404" code="404" description={t('404')} />;
}
