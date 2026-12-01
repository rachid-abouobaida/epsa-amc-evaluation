'use client';

import { App as AntdApp, ConfigProvider } from 'antd';
import type { Locale as AntdLocale } from 'antd/es/locale';
import arEG from 'antd/locale/ar_EG';
import enUS from 'antd/locale/en_US';
import frFR from 'antd/locale/fr_FR';
import dayjs from 'dayjs';
import 'dayjs/locale/ar-ma';
import 'dayjs/locale/en';
import 'dayjs/locale/fr';
import { getLocaleDirection } from '@/features/site/config';
import type { Locale } from '@/features/i18n/routing';
import { useLocale } from 'next-intl';
import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type PropsWithChildren,
} from 'react';
import { buildAntdTheme, hexToRgba } from './theme-tokens';
import {
  DEFAULT_THEME_STATE,
  THEME_COOKIES,
  THEME_COOKIE_OPTIONS,
  normalizeHexColor,
  resolveMode,
  type ThemeState,
} from './theme-state';
import { ThemeContext, type ThemeContextValue } from './use-theme';

/**
 * antd ships no `ar_MA`; `ar_EG` provides the strings it owns (picker
 * placeholders, pagination, empty text), which are not Egypt-specific. Month
 * and weekday *names* come from the dayjs locale instead — see below.
 */
const ANTD_LOCALES: Record<Locale, AntdLocale> = {
  fr: frFR,
  en: enUS,
  ar: arEG,
};

/**
 * `ar-ma` carries the Moroccan month names the antd DatePicker renders
 * (`يوليوز`, `غشت`, `شتنبر`…), while `ar` would give the MSA/Levantine set.
 */
const DAYJS_LOCALES: Record<Locale, string> = {
  fr: 'fr',
  en: 'en',
  ar: 'ar-ma',
};

/** Reads `prefers-color-scheme` and keeps it live. */
function useSystemPrefersDark(): boolean {
  const [prefersDark, setPrefersDark] = useState(false);

  useEffect(() => {
    const query = window.matchMedia('(prefers-color-scheme: dark)');
    const update = (event: MediaQueryList | MediaQueryListEvent) =>
      setPrefersDark(event.matches);
    update(query);
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);

  return prefersDark;
}

function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);

  useEffect(() => {
    const query = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = (event: MediaQueryList | MediaQueryListEvent) =>
      setReduced(event.matches);
    update(query);
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);

  return reduced;
}

function writeCookie(name: string, value: string): void {
  const { path, maxAge, sameSite } = THEME_COOKIE_OPTIONS;
  document.cookie = `${name}=${encodeURIComponent(value)}; path=${path}; max-age=${maxAge}; samesite=${sameSite}`;
}

export interface ThemeProviderProps {
  /**
   * State parsed from cookies during SSR. Passing it in means the first paint
   * already has the right theme — no flash, no hydration mismatch.
   */
  initialState?: ThemeState;
}

/**
 * Owns the user's appearance preferences (theme, density, accent, sidebar),
 * exposes them through context, persists them as cookies, and configures antd
 * (`ConfigProvider` + `App`) accordingly — including RTL direction and locale.
 *
 * Rendered once in `src/app/providers.tsx`, inside `AntdRegistry`.
 */
export function ThemeProvider({
  children,
  initialState = DEFAULT_THEME_STATE,
}: PropsWithChildren<ThemeProviderProps>) {
  const locale = useLocale() as Locale;
  const [state, setState] = useState<ThemeState>(initialState);
  const [mounted, setMounted] = useState(false);
  const systemPrefersDark = useSystemPrefersDark();
  const reducedMotion = usePrefersReducedMotion();

  const mode = resolveMode(state.theme, systemPrefersDark);

  useEffect(() => setMounted(true), []);

  // Persist + reflect the theme on <html> so Tailwind's `dark:` variant and the
  // browser chrome (theme-color) follow along immediately.
  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('dark', mode === 'dark');
    root.style.setProperty('--accent', state.accent);
    root.style.setProperty('--accent-soft', hexToRgba(state.accent, 0.12));
    // The rail's active bar / selected pill follow the accent too.
    root.style.setProperty('--rail-accent', state.accent);
    root.style.setProperty('--rail-selected-bg', hexToRgba(state.accent, 0.16));
    root.dataset.density = state.density;
    writeCookie(THEME_COOKIES.theme, state.theme);
    writeCookie(THEME_COOKIES.density, state.density);
    writeCookie(THEME_COOKIES.accent, state.accent);
  }, [mode, state]);

  useEffect(() => {
    dayjs.locale(DAYJS_LOCALES[locale] ?? 'fr');
  }, [locale]);

  const setTheme = useCallback((theme: ThemeState['theme']) => {
    setState((previous) => ({ ...previous, theme }));
  }, []);

  const setDensity = useCallback((density: ThemeState['density']) => {
    setState((previous) => ({ ...previous, density }));
  }, []);

  const setAccent = useCallback((accent: string) => {
    const normalized = normalizeHexColor(accent);
    if (!normalized) return;
    setState((previous) => ({ ...previous, accent: normalized }));
  }, []);

  const value = useMemo<ThemeContextValue>(
    () => ({
      ...state,
      mode,
      isDark: mode === 'dark',
      mounted,
      setTheme,
      toggleTheme: () =>
        setState((previous) => ({
          ...previous,
          theme:
            resolveMode(previous.theme, systemPrefersDark) === 'dark'
              ? 'light'
              : 'dark',
        })),
      setDensity,
      toggleDensity: () =>
        setState((previous) => ({
          ...previous,
          density: previous.density === 'compact' ? 'comfortable' : 'compact',
        })),
      setAccent,
      reset: () => setState(DEFAULT_THEME_STATE),
    }),
    [state, mode, mounted, systemPrefersDark, setTheme, setDensity, setAccent],
  );

  const antdTheme = useMemo(
    () =>
      buildAntdTheme({
        mode,
        accent: state.accent,
        density: state.density,
        motion: !reducedMotion,
      }),
    [mode, state.accent, state.density, reducedMotion],
  );

  return (
    <ThemeContext.Provider value={value}>
      <ConfigProvider
        direction={getLocaleDirection(locale)}
        locale={ANTD_LOCALES[locale] ?? frFR}
        theme={antdTheme}
        card={{ variant: 'borderless' }}
      >
        <AntdApp>{children}</AntdApp>
      </ConfigProvider>
    </ThemeContext.Provider>
  );
}
