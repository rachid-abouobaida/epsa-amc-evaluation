import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { ErrorPage } from '@/features/errors/error-page';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('nav');

  return { title: t('error403') };
}

/** Shared 403 screen. The real authorization failure is `/forbidden`. */
export default async function Error403Page() {
  const t = await getTranslations('errors.pages');

  return <ErrorPage status="403" code="403" description={t('403')} />;
}
