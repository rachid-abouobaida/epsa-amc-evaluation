import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { requirePermission } from '@/features/auth/rbac/require';
import { OrganizationSettings } from '@/features/settings/organization-settings';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('settings.organization');

  return { title: t('title') };
}

/** Workspace-level settings. Requires `settings.manage`. */
export default async function SettingsOrganizationPage() {
  await requirePermission('settings.manage', '/settings/organization');

  return <OrganizationSettings />;
}
