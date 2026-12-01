import { theme as antdTheme, type ThemeConfig } from 'antd';
import { siteConfig } from '@/features/site/config';
import type { Density, ResolvedTheme } from './theme-state';

/**
 * Design tokens and antd theme construction.
 *
 * One function builds the whole antd `ThemeConfig` from the four user
 * preferences, so every component (including ones added later) inherits the
 * same look. Tailwind reads the same values through CSS custom properties set
 * in `globals.css` / the theme provider.
 */

/** Applied to antd typography and Tailwind's `font-sans`. */
export const FONT_FAMILY =
  "var(--font-sans), 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, 'Noto Sans Arabic', sans-serif";

/** Shell geometry, shared by sidebar, drawer and content offsets. */
export const APP_HEADER_HEIGHT = 64;
export const SIDEBAR_WIDTH = 264;
export const SIDEBAR_COLLAPSED_WIDTH = 80;
/** Indentation of a nested menu level; keeps icons on the rail axis. */
export const SIDEBAR_INLINE_INDENT = 24;

/** Accent presets shown in the appearance settings (and command palette). */
export const ACCENT_PRESETS = [
  { key: 'indigo', label: 'Indigo', color: '#4f46e5' },
  { key: 'violet', label: 'Violet', color: '#7c3aed' },
  { key: 'blue', label: 'Blue', color: '#2563eb' },
  { key: 'cyan', label: 'Cyan', color: '#0891b2' },
  { key: 'emerald', label: 'Emerald', color: '#059669' },
  { key: 'amber', label: 'Amber', color: '#d97706' },
  { key: 'rose', label: 'Rose', color: '#e11d48' },
] as const;

export const DENSITY_OPTIONS: readonly Density[] = [
  'comfortable',
  'compact',
] as const;

/** Backgrounds per theme, mirrored into CSS variables by globals.css. */
export const SURFACE_TOKENS: Record<
  ResolvedTheme,
  {
    layout: string;
    container: string;
    elevated: string;
    border: string;
  }
> = {
  light: {
    layout: '#f6f7fb',
    container: '#ffffff',
    elevated: '#ffffff',
    border: '#e8eaf0',
  },
  dark: {
    layout: '#0a0c12',
    container: '#12151d',
    elevated: '#171b25',
    border: '#242938',
  },
};

/** The navigation rail is always dark, in both app themes. */
export const SIDEBAR_DARK_BG = '#101b34';
export const SIDEBAR_DARK_ELEVATED = '#1b2a49';

export interface AntdThemeInput {
  mode: ResolvedTheme;
  accent: string;
  density: Density;
  /** Respect `prefers-reduced-motion`. */
  motion: boolean;
}

/** `#4f46e5` + `0.16` → `rgba(79, 70, 229, 0.16)`. */
export function hexToRgba(hex: string, alpha: number): string {
  const normalized = hex.replace('#', '');
  const full =
    normalized.length === 3
      ? normalized
          .split('')
          .map((char) => char + char)
          .join('')
      : normalized;
  const int = Number.parseInt(full, 16);
  const r = (int >> 16) & 255;
  const g = (int >> 8) & 255;
  const b = int & 255;
  return `rgba(${r}, ${g}, ${b}, ${Math.min(Math.max(alpha, 0), 1)})`;
}

/**
 * Builds the antd `ThemeConfig`. Called on every theme change, so it stays a
 * pure, cheap object literal.
 */
export function buildAntdTheme({
  mode,
  accent,
  density,
  motion,
}: AntdThemeInput): ThemeConfig {
  const compact = density === 'compact';
  const surface = SURFACE_TOKENS[mode];
  // The navigation rail is always dark (Next-Starter's choice): it does not
  // follow the app theme, so its tokens are pinned to the rail palette.
  const sidebarBg = SIDEBAR_DARK_BG;

  const algorithm = compact
    ? [
        mode === 'dark' ? antdTheme.darkAlgorithm : antdTheme.defaultAlgorithm,
        antdTheme.compactAlgorithm,
      ]
    : mode === 'dark'
      ? antdTheme.darkAlgorithm
      : antdTheme.defaultAlgorithm;

  return {
    algorithm,
    token: {
      colorPrimary: accent,
      colorInfo: accent,
      borderRadius: siteConfig.theme.defaultRadius,
      borderRadiusLG: siteConfig.theme.defaultRadius + 4,
      borderRadiusSM: Math.max(siteConfig.theme.defaultRadius - 4, 4),
      fontFamily: FONT_FAMILY,
      fontSize: compact ? 13 : 14,
      controlHeight: compact ? 30 : 38,
      controlHeightLG: compact ? 36 : 44,
      controlHeightSM: compact ? 24 : 30,
      colorBgLayout: surface.layout,
      colorBgContainer: surface.container,
      colorBgElevated: surface.elevated,
      colorBorderSecondary: surface.border,
      motion: motion,
      wireframe: false,
      boxShadowTertiary:
        mode === 'dark'
          ? '0 2px 4px 0 rgba(0, 0, 0, 0.3), 0 8px 24px -8px rgba(0, 0, 0, 0.5)'
          : '0 1px 2px 0 rgba(16, 24, 40, 0.04), 0 8px 24px -12px rgba(16, 24, 40, 0.12)',
    },
    components: {
      Layout: {
        headerHeight: APP_HEADER_HEIGHT,
        headerPadding: '0 16px',
        siderBg: sidebarBg,
        bodyBg: surface.layout,
        headerBg: surface.container,
      },
      Menu: {
        itemHeight: compact ? 34 : 40,
        itemMarginInline: 8,
        itemMarginBlock: 2,
        itemBorderRadius: 8,
        itemPaddingInline: 12,
        iconMarginInlineEnd: 10,
        iconSize: 16,
        collapsedIconSize: 18,
        activeBarWidth: 0,
        subMenuItemBorderRadius: 6,
        darkItemBg: sidebarBg,
        darkSubMenuItemBg: 'transparent',
        darkPopupBg: SIDEBAR_DARK_ELEVATED,
        darkItemColor: 'rgba(255, 255, 255, 0.72)',
        darkItemHoverColor: '#ffffff',
        darkItemHoverBg: 'rgba(255, 255, 255, 0.06)',
        darkItemSelectedColor: '#ffffff',
        darkItemSelectedBg: hexToRgba(accent, 0.18),
        darkGroupTitleColor: 'rgba(255, 255, 255, 0.45)',
      },
      Card: {
        headerFontSize: 16,
        paddingLG: compact ? 16 : 20,
      },
      Table: {
        headerBg: mode === 'dark' ? surface.elevated : '#fafbfc',
        headerSplitColor: 'transparent',
        rowHoverBg: mode === 'dark' ? surface.elevated : '#f8f9fc',
        cellPaddingBlock: compact ? 8 : 14,
        cellPaddingInline: 16,
        borderColor: surface.border,
      },
      Button: {
        fontWeight: 500,
        primaryShadow: 'none',
        defaultShadow: 'none',
      },
      Input: { paddingBlock: compact ? 4 : 6 },
      Select: { optionHeight: compact ? 28 : 34 },
      Tabs: { horizontalItemGutter: 24 },
      Tag: { defaultBg: hexToRgba(accent, 0.1), defaultColor: accent },
    },
  };
}
