import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { AuthShell } from '@/features/auth/components/auth-shell';
import { LockScreen } from '@/features/auth/components/lock-screen';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('auth');

  return { title: t('lockScreen') };
}

/**
 * Lock screen.
 *
 * Deliberately *outside* the `(app)` group: the shell redirects here when the
 * privacy latch is set, so it must render without the rail or the topbar. It is
 * also outside `(auth)`, whose layout bounces signed-in users back to the
 * console — the lock screen only makes sense for a signed-in session.
 */
export default function LockPage() {
  return (
    <AuthShell>
      <LockScreen />
    </AuthShell>
  );
}
