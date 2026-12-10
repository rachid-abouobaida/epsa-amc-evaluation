'use client';

import {
  CheckCircleFilled,
  LockOutlined,
  SafetyCertificateOutlined,
} from '@ant-design/icons';
import Image from 'next/image';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { Brand } from '@/components/layout/brand';
import { LanguageSwitcher } from '@/components/shared/language-switcher';
import { ThemeToggle } from '@/components/shared/theme-toggle';
import { siteConfig } from '@/features/site/config';

export interface AuthShellProps {
  children: ReactNode;
}

const CURRENT_YEAR = new Date().getFullYear();

/**
 * Institutional AuthShell for École Polytechnique des Sciences Agronomiques d'Agadir (EPSA).
 *
 * Implements a balanced two-zone layout:
 * - Left: Official institutional identity with subtle, discreet background campus photography.
 * - Right: Centered, single-screen authentication form without vertical scrolling.
 */
export function AuthShell({ children }: AuthShellProps) {
  const t = useTranslations('auth');
  const currentYear = CURRENT_YEAR;

  return (
    <div className="flex h-screen max-h-screen w-full overflow-hidden bg-[var(--background)]">
      {/* -------------------------------------------------------------------- */}
      {/* ZONE INSTITUTIONNELLE (Desktop Left Column)                          */}
      {/* -------------------------------------------------------------------- */}
      <aside className="relative hidden h-full w-1/2 flex-col justify-between overflow-hidden bg-slate-950 p-8 text-white lg:flex xl:w-5/12 xl:p-10">
        {/* Background Campus Photography with lightened, discrete overlay */}
        <div className="absolute inset-0 z-0">
          <Image
            src="/brand/institution.webp"
            alt="Campus EPSA Agadir"
            fill
            priority
            sizes="50vw"
            className="scale-105 object-cover object-center opacity-75 transition-transform duration-1000"
          />
          {/* Lightened base slate gradient overlay to let the photo appear discreetly */}
          <div className="absolute inset-0 bg-gradient-to-br from-slate-950/80 via-slate-900/50 to-slate-950/75" />
          {/* Subtle green radiation / radial luminescence flare */}
          <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_28%_28%,rgba(52,211,153,0.26)_0%,rgba(16,185,129,0.15)_35%,rgba(5,150,105,0.06)_60%,transparent_75%)] mix-blend-screen" />
          {/* Secondary green radiation aura */}
          <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_bottom_left,rgba(16,185,129,0.18)_0%,transparent_60%)]" />
          {/* Soft luminous flare behind top-left seal */}
          <div className="pointer-events-none absolute -top-12 -left-12 h-72 w-72 rounded-full bg-sky-400/20 blur-3xl" />
          {/* Subtle gold accent stripe at the bottom */}
          <div className="absolute inset-x-0 bottom-0 z-10 h-1 bg-gradient-to-r from-transparent via-amber-400/60 via-50% to-transparent" />
        </div>

        {/* Institutional Top: Seal & Official Titles */}
        <div className="relative z-10">
          <div className="flex items-center gap-4">
            <div className="relative flex h-[72px] w-[72px] shrink-0 items-center justify-center rounded-2xl bg-white p-2 shadow-[0_18px_40px_-14px_rgba(0,0,0,0.6)] ring-1 ring-white/60">
              <Image
                src="/brand/logo-seal.png"
                alt="Sceau EPSA"
                width={56}
                height={56}
                className="h-full w-full object-contain"
                priority
              />
            </div>
            <div className="min-w-0">
              <p className="text-xl font-bold tracking-tight text-white">
                {siteConfig.organization.logoText}
              </p>
              <p className="mt-1 max-w-[320px] text-[12px] leading-snug text-slate-300">
                {t('brandSubtitle')}
              </p>
            </div>
          </div>
        </div>

        {/* Center: Clean presentation statement without heavy text pillars */}
        <div className="relative z-10 my-auto max-w-lg py-8">
          <div className="inline-flex items-center gap-2 rounded-full bg-accent/25 px-3 py-1 text-xs font-semibold text-white ring-1 ring-white/20 backdrop-blur-xs">
            <SafetyCertificateOutlined />
            <span>{t('portalBadge')}</span>
          </div>

          <h2 className="mt-4 text-3xl font-bold tracking-tight text-white xl:text-4xl">
            {t('welcomeTitle')}
          </h2>
          <p className="mt-3 max-w-md text-[15px] leading-relaxed text-slate-200/90">
            {t('welcomeSubtitle')}
          </p>

          <ul className="mt-7 space-y-3">
            {[
              t('featureExams'),
              t('featureCopies'),
              t('featureResults'),
            ].map((feature) => (
              <li
                key={feature}
                className="flex items-center gap-3 text-[13px] font-medium text-slate-200"
              >
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-emerald-400/15 text-[11px] text-emerald-300 ring-1 ring-emerald-300/25">
                  <CheckCircleFilled />
                </span>
                {feature}
              </li>
            ))}
          </ul>
        </div>

        {/* Bottom Footer: Security & Legal Mentions */}
        <div className="relative z-10 flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-4 text-[12px] text-slate-400">
          <div className="flex items-center gap-2 text-slate-300">
            <LockOutlined />
            <span className="font-medium">{t('securityBadge')}</span>
          </div>
          <p className="font-mono text-[11px] text-slate-400/80">
            {siteConfig.domain.replace(/^https?:\/\//, '')}
          </p>
        </div>
      </aside>

      {/* -------------------------------------------------------------------- */}
      {/* ZONE DE CONNEXION (Right Column)                                     */}
      {/* -------------------------------------------------------------------- */}
      <div className="relative flex h-full w-full flex-col overflow-hidden lg:w-1/2 xl:w-7/12">
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,rgba(22,119,255,0.08),transparent_55%)] dark:bg-[radial-gradient(ellipse_at_top_right,rgba(22,119,255,0.14),transparent_55%)]"
        />

        {/* Top Header with Switchers & Mobile Brand */}
        <header className="relative z-10 flex h-16 shrink-0 items-center justify-between border-b border-black/5 px-4 sm:px-8 dark:border-white/5">
          <Link
            href="/"
            className="!text-slate-900 lg:hidden dark:!text-white"
            aria-label={siteConfig.appName}
          >
            <Brand solid />
          </Link>
          <span className="hidden items-center gap-2 text-[12px] text-slate-500 lg:flex dark:text-slate-400">
            <LockOutlined />
            {t('restrictedAccess')}
          </span>
          <div className="ms-auto flex items-center gap-1.5">
            <LanguageSwitcher />
            <ThemeToggle />
          </div>
        </header>

        {/* Main Content Area - Centered without scroll on desktop */}
        <main className="relative z-10 flex flex-1 items-center justify-center overflow-y-auto px-4 py-6 sm:px-8 lg:overflow-hidden">
          <div className="w-full max-w-[440px]">{children}</div>
        </main>

        <footer className="relative z-10 hidden shrink-0 items-center justify-between border-t border-black/5 px-8 py-3 text-[11px] text-slate-500 lg:flex dark:border-white/5 dark:text-slate-400">
          <span>{t('copyrightNotice', { year: currentYear })}</span>
          <a
            href={`mailto:${siteConfig.supportEmail}`}
            className="font-medium text-slate-600 transition-colors hover:text-accent dark:text-slate-300"
          >
            {t('footerHelp')} · {siteConfig.supportEmail}
          </a>
        </footer>
      </div>
    </div>
  );
}
