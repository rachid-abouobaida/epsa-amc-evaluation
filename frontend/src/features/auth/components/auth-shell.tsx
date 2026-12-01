'use client';

import { LockOutlined, SafetyCertificateOutlined } from '@ant-design/icons';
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
          <div className="absolute inset-0 bg-gradient-to-br from-slate-950/70 via-slate-900/40 to-slate-950/65" />
          {/* Subtle green radiation / radial luminescence flare */}
          <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_28%_28%,rgba(52,211,153,0.26)_0%,rgba(16,185,129,0.15)_35%,rgba(5,150,105,0.06)_60%,transparent_75%)] mix-blend-screen" />
          {/* Secondary green radiation aura */}
          <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_bottom_left,rgba(16,185,129,0.18)_0%,transparent_60%)]" />
          {/* Soft luminous flare behind top-left seal */}
          <div className="pointer-events-none absolute -top-12 -left-12 h-72 w-72 rounded-full bg-emerald-400/20 blur-3xl" />
          {/* Subtle gold accent stripe at the bottom */}
          <div className="absolute inset-x-0 bottom-0 z-10 h-1 bg-gradient-to-r from-transparent via-amber-400/60 via-50% to-transparent" />
        </div>

        {/* Institutional Top: Seal & Official Titles */}
        <div className="relative z-10">
          <div className="flex items-center gap-3.5">
            <div className="relative flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-white/10 p-2 shadow-md ring-1 ring-white/20 backdrop-blur-md">
              <Image
                src="/brand/logo-seal.png"
                alt="Sceau Officiel EPSA"
                width={46}
                height={46}
                className="object-contain"
                priority
              />
            </div>
            <div>
              <p className="font-arabic text-[11px] font-medium tracking-wide text-emerald-300/90">
                {t('kingdomHeader')}
              </p>
              <h1 className="text-base leading-tight font-bold tracking-tight text-white sm:text-lg">
                {t('institutionName')}
              </h1>
              <p className="text-xs font-semibold text-emerald-400">
                {t('campusName')}
              </p>
            </div>
          </div>
        </div>

        {/* Center: Clean presentation statement without heavy text pillars */}
        <div className="relative z-10 my-auto max-w-md py-6">
          <div className="inline-flex items-center gap-2 rounded-full bg-emerald-500/20 px-3 py-1 text-xs font-semibold text-emerald-300 ring-1 ring-emerald-500/40 backdrop-blur-xs">
            <SafetyCertificateOutlined className="text-emerald-400" />
            <span>{t('portalBadge')}</span>
          </div>

          <h2 className="mt-3 text-2xl font-bold tracking-tight text-white xl:text-3xl">
            {t('welcomeTitle')}
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-slate-200/90">
            {t('welcomeSubtitle')}
          </p>
        </div>

        {/* Bottom Footer: Security & Legal Mentions */}
        <div className="relative z-10 border-t border-white/10 pt-3 text-[11px] text-slate-400">
          <div className="flex items-center gap-2 text-emerald-400/90">
            <LockOutlined />
            <span className="font-medium">{t('securityBadge')}</span>
          </div>
          <p className="mt-1 text-slate-400/80">
            {t('copyrightNotice', { year: currentYear })}
          </p>
        </div>
      </aside>

      {/* -------------------------------------------------------------------- */}
      {/* ZONE DE CONNEXION (Right Column)                                     */}
      {/* -------------------------------------------------------------------- */}
      <div className="flex h-full w-full flex-col overflow-hidden lg:w-1/2 xl:w-7/12">
        {/* Top Header with Switchers & Mobile Brand */}
        <header className="flex h-14 shrink-0 items-center justify-between border-b border-black/5 px-4 sm:px-8 dark:border-white/5">
          <Link href="/" className="lg:hidden" aria-label={siteConfig.appName}>
            <Brand />
          </Link>
          <div className="hidden text-xs font-medium text-slate-500 lg:block dark:text-slate-400">
            {siteConfig.organization.name}
          </div>

          <div className="ms-auto flex items-center gap-1.5">
            <LanguageSwitcher />
            <ThemeToggle />
          </div>
        </header>

        {/* Main Content Area - Centered without scroll on desktop */}
        <main className="flex flex-1 items-center justify-center overflow-y-auto px-4 py-4 sm:px-8 lg:overflow-hidden">
          <div className="w-full max-w-[420px]">{children}</div>
        </main>
      </div>
    </div>
  );
}
