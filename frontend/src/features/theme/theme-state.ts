import { siteConfig } from '@/features/site/config';

/**
 * Theme *state*: the small, serialisable set of preferences a user can change.
 * Kept framework-free (no React, no antd) so it can be:
 *   - read from cookies on the server during SSR, and
 *   - unit-tested without a DOM.
 *
 * `theme-tokens.ts` turns this state into antd/design tokens;
 * `theme-provider.tsx` owns the React plumbing.
 */

export type ThemePreference = 'light' | 'dark' | 'system';
export type ResolvedTheme = 'light' | 'dark';
export type Density = 'comfortable' | 'compact';

export interface ThemeState {
  /** What the user picked (may be `system`). */
  theme: ThemePreference;
  density: Density;
  /** Hex accent colour, applied as antd's `colorPrimary`. */
  accent: string;
}

/** Cookie names are namespaced so several apps can share a domain. */
export const THEME_COOKIES = {
  theme: 'next-starter.theme',
  density: 'next-starter.density',
  accent: 'next-starter.accent',
} as const;

export const DEFAULT_THEME_STATE: ThemeState = {
  theme: 'system',
  density: 'comfortable',
  accent: siteConfig.theme.defaultAccent,
};

const THEME_VALUES: ReadonlySet<ThemePreference> = new Set([
  'light',
  'dark',
  'system',
]);
const DENSITY_VALUES: ReadonlySet<Density> = new Set([
  'comfortable',
  'compact',
]);
const HEX_COLOR = /^#[0-9a-f]{6}$/i;

export function isThemePreference(value: unknown): value is ThemePreference {
  return THEME_VALUES.has(value as ThemePreference);
}

export function isDensity(value: unknown): value is Density {
  return DENSITY_VALUES.has(value as Density);
}

/** Accepts `#rgb` and normalises to `#rrggbb`; returns null when invalid. */
export function normalizeHexColor(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (/^#[0-9a-f]{3}$/i.test(trimmed)) {
    const [r, g, b] = trimmed.slice(1);
    return `#${r}${r}${g}${g}${b}${b}`.toLowerCase();
  }
  return HEX_COLOR.test(trimmed) ? trimmed.toLowerCase() : null;
}

/**
 * Validates raw cookie values and falls back field-by-field, so a stale or
 * tampered cookie can never break rendering.
 */
export function resolveThemeState(
  values: Partial<Record<keyof ThemeState, string | undefined>>,
): ThemeState {
  return {
    theme: isThemePreference(values.theme)
      ? values.theme
      : DEFAULT_THEME_STATE.theme,
    density: isDensity(values.density)
      ? values.density
      : DEFAULT_THEME_STATE.density,
    accent: normalizeHexColor(values.accent) ?? DEFAULT_THEME_STATE.accent,
  };
}

/** Collapses a preference + OS setting into the theme actually rendered. */
export function resolveMode(
  preference: ThemePreference,
  systemPrefersDark: boolean,
): ResolvedTheme {
  if (preference === 'system') return systemPrefersDark ? 'dark' : 'light';
  return preference;
}

/** Attributes shared by every theme cookie. */
export const THEME_COOKIE_OPTIONS = {
  path: '/',
  maxAge: 60 * 60 * 24 * 365,
  sameSite: 'lax',
} as const;
