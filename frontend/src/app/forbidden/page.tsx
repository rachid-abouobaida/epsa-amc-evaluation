import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { ForbiddenPage } from '@/features/auth/components/forbidden-page';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('errors');

  return {
    title: t('forbidden.title'),
    robots: { index: false, follow: false },
  };
}

/**
 * 403 screen. It lives at the app root (not inside `(app)`) so it renders
 * full-screen for a signed-in but unauthorised user — the exact case
 * `requirePermission()` redirects here for.
 */
export default function ForbiddenRoute() {
  return <ForbiddenPage />;
}
