import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { SecuritySettings } from '@/features/settings/security-settings';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('settings.security');

  return { title: t('title') };
}

/** Account security: password hand-off to the IdP, 2FA and active sessions. */
export default function SettingsSecurityPage() {
  return <SecuritySettings />;
}
