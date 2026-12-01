import type { MetadataRoute } from 'next';
import {
  defaultLocale,
  getLocaleDefinition,
  siteConfig,
} from '@/features/site/config';

/**
 * Web app manifest. Kept in code (not a static file) so the product name,
 * accent and direction always track `site.config.json`.
 */
export default function manifest(): MetadataRoute.Manifest {
  const locale = getLocaleDefinition(defaultLocale);

  return {
    name: siteConfig.appName,
    short_name: siteConfig.organization.logoText,
    description: siteConfig.description,
    start_url: '/',
    scope: '/',
    display: 'standalone',
    orientation: 'portrait-primary',
    lang: locale.tag,
    dir: locale.direction,
    background_color: '#f6f7fb',
    theme_color: siteConfig.theme.defaultAccent,
    categories: ['productivity', 'developer-tools'],
    icons: [
      { src: '/icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' },
      { src: '/favicon.ico', sizes: '48x48', type: 'image/x-icon' },
      { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
    ],
    shortcuts: [
      {
        name: 'Dashboard',
        short_name: 'Dashboard',
        description: 'Open the admin dashboard',
        url: '/dashboard',
      },
    ],
  };
}
