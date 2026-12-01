import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { ProfileSettings } from '@/features/settings/profile-settings';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('settings.profile');

  return { title: t('title') };
}

/** Editable identity fields plus a read-only session summary. */
export default function SettingsProfilePage() {
  return <ProfileSettings />;
}
