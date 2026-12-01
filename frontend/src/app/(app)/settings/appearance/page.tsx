import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { AppearanceSettings } from '@/features/settings/appearance-settings';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('settings.appearance');

  return { title: t('title') };
}

/** Theme, density, accent and sidebar variant preferences. */
export default function SettingsAppearancePage() {
  return <AppearanceSettings />;
}
