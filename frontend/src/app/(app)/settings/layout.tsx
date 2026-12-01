import type { ReactNode } from 'react';
import { SettingsNav } from '@/features/settings/settings-nav';

/**
 * Settings shell. The secondary navigation is shared by every settings page so
 * the strip and the sidebar (both derived from `nav-config.ts`) can never
 * disagree about which pages exist.
 */
export default function SettingsLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <SettingsNav />
      {children}
    </>
  );
}
