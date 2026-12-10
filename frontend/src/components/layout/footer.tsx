'use client';

import { useTranslations } from 'next-intl';
import { siteConfig } from '@/features/site/config';
import { BrandMark } from './brand';

const CURRENT_YEAR = new Date().getFullYear();

/**
 * Slim application footer, aligned on the Admission console.
 */
export function AppFooter() {
  const t = useTranslations('app');

  return (
    <footer className="mt-auto border-t border-black/6 px-4 py-4 sm:px-6 lg:px-8 dark:border-white/8">
      <div className="mx-auto flex w-full max-w-[1500px] flex-col items-center justify-between gap-2 text-xs text-black/50 sm:flex-row dark:text-white/45">
        <span className="flex items-center gap-2">
          <BrandMark size={18} />
          <span>
            © {CURRENT_YEAR} {siteConfig.organization.logoText}
          </span>
        </span>

        <span className="flex items-center gap-3">
          <span>
            {t('version')} {siteConfig.version}
          </span>
        </span>
      </div>
    </footer>
  );
}
