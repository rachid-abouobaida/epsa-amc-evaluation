import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { ErrorsOverview } from '@/features/errors/errors-overview';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('nav');

  return { title: t('errorPages') };
}

/** Catalogue of the shared error screens; each one is also a rail entry. */
export default function ErrorsPage() {
  return <ErrorsOverview />;
}
