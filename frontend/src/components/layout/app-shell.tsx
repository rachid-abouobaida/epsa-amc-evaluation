'use client';

import { usePathname } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { CommandPalette } from '@/components/shared/command-palette';
import { Breadcrumbs } from './breadcrumbs';
import { AppFooter } from './footer';
import { LockGate } from './lock-gate';
import { MobileNav } from './mobile-nav';
import { Sidebar } from './sidebar';
import { Topbar } from './topbar';

const COLLAPSED_STORAGE_KEY = 'next-starter.sidebar.collapsed';

export interface AppShellProps {
  children: ReactNode;
}

/**
 * Authenticated application shell: persistent sidebar, sticky header, page
 * canvas and footer.
 *
 * Owns the two pieces of chrome state the header and the rail share — the
 * collapsed flag and the mobile drawer — plus the command palette. Everything
 * else (navigation data, theme, auth) lives in its own feature module.
 */
export function AppShell({ children }: AppShellProps) {
  const t = useTranslations('app');
  const pathname = usePathname() ?? '/dashboard';
  const [collapsed, setCollapsed] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);

  // Restore the previous rail state after hydration. Reading in an effect (not
  // an initialiser) keeps the server HTML and the first client render equal.
  useEffect(() => {
    try {
      setCollapsed(
        window.localStorage.getItem(COLLAPSED_STORAGE_KEY) === 'true',
      );
    } catch {
      /* private mode: the rail simply defaults to expanded */
    }
  }, []);

  const toggleCollapsed = useCallback(() => {
    setCollapsed((previous) => {
      const next = !previous;
      try {
        window.localStorage.setItem(COLLAPSED_STORAGE_KEY, String(next));
      } catch {
        /* ignore persistence failures */
      }
      return next;
    });
  }, []);

  // Close the drawer whenever the route changes.
  useEffect(() => {
    setMobileNavOpen(false);
  }, [pathname]);

  // Ctrl+K (Windows/Linux) and Cmd+K (macOS) open the palette.
  useEffect(() => {
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setPaletteOpen((open) => !open);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  return (
    <div className="flex min-h-dvh bg-[var(--background)]">
      <a
        href="#main-content"
        className="sr-only rounded-md bg-[var(--accent)] px-3 py-2 text-sm text-white focus:not-sr-only focus:absolute focus:start-2 focus:top-2 focus:z-50"
      >
        {t('skipToContent')}
      </a>

      <div className="sticky top-0 hidden h-dvh shrink-0 lg:block">
        <Sidebar collapsed={collapsed} />
      </div>

      <div className="flex min-h-dvh min-w-0 flex-1 flex-col">
        <Topbar
          collapsed={collapsed}
          onToggleCollapsed={toggleCollapsed}
          onOpenMobileNav={() => setMobileNavOpen(true)}
          onOpenSearch={() => setPaletteOpen(true)}
        />

        <main
          id="main-content"
          className="flex-1 px-4 py-5 sm:px-6 lg:px-8 lg:py-7"
        >
          <div className="mx-auto w-full max-w-[1500px]">
            <div className="mb-3">
              <Breadcrumbs />
            </div>
            <LockGate>{children}</LockGate>
          </div>
        </main>

        <AppFooter />
      </div>

      <MobileNav open={mobileNavOpen} onClose={() => setMobileNavOpen(false)} />
      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
      />
    </div>
  );
}
