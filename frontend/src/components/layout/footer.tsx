'use client';

import { GithubOutlined } from '@ant-design/icons';
import { useTranslations } from 'next-intl';
import { siteConfig } from '@/features/site/config';
import { BrandMark } from './brand';

const CURRENT_YEAR = new Date().getFullYear();

/**
 * Slim application footer. Deliberately quiet: it anchors the page, carries the
 * version (handy when a bug report says "on v0.1.0") and links out.
 */
export function AppFooter() {
  const t = useTranslations('app');

  return (
    <footer className="mt-auto border-t border-black/6 px-4 py-4 sm:px-6 lg:px-8 dark:border-white/8">
      <div className="mx-auto flex w-full max-w-[1500px] flex-col items-center justify-between gap-2 text-xs text-black/50 sm:flex-row dark:text-white/45">
        <span className="flex items-center gap-2">
          <BrandMark size={18} />
          <span>
            © {CURRENT_YEAR} {siteConfig.organization.name}
          </span>
          <span aria-hidden>·</span>
          <span>{t('footer')}</span>
          <span aria-hidden>·</span>
          <a
            href="https://www.auto-multiple-choice.net/"
            target="_blank"
            rel="noreferrer"
            className="transition-colors hover:text-[var(--accent)]"
          >
            Moteur de correction optique open source
          </a>
        </span>

        <span className="flex items-center gap-3">
          <a
            href={siteConfig.links.documentation}
            target="_blank"
            rel="noreferrer"
            className="transition-colors hover:text-[var(--accent)]"
          >
            {t('help')}
          </a>
          <span aria-hidden>·</span>
          <span>
            {t('version')} {siteConfig.version}
          </span>
          <a
            href={siteConfig.links.repository}
            target="_blank"
            rel="noreferrer"
            aria-label={siteConfig.links.repository}
            className="transition-colors hover:text-[var(--accent)]"
          >
            <GithubOutlined />
          </a>
        </span>
      </div>
    </footer>
  );
}
