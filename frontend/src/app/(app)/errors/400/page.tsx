import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { ErrorPage } from '@/features/errors/error-page';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('nav');

  return { title: t('error400') };
}

/** Shared 400 screen. `warning` is antd's closest `Result` preset. */
export default async function Error400Page() {
  const t = await getTranslations('errors.pages');

  return <ErrorPage status="warning" code="400" description={t('400')} />;
}
