import { Inter, Noto_Sans_Arabic } from 'next/font/google';

/**
 * Latin-first UI font. `variable` exposes it as a CSS custom property so
 * Tailwind and the antd theme share one family definition (see `styles` and
 * `theme-tokens.ts`).
 */
export const fontSans = Inter({
  subsets: ['latin', 'latin-ext'],
  display: 'swap',
  variable: '--font-inter',
});

/**
 * Arabic companion. Inter has no Arabic coverage, so the fallback chain puts
 * this second: Latin text keeps Inter's metrics, Arabic text renders in a
 * matching humanist sans instead of a browser default.
 */
export const fontArabic = Noto_Sans_Arabic({
  subsets: ['arabic'],
  display: 'swap',
  variable: '--font-arabic',
  weight: ['400', '500', '600', '700'],
});
