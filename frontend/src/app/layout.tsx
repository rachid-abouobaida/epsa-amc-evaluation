import { AntdRegistry } from '@ant-design/nextjs-registry';
import type { Metadata, Viewport } from 'next';
import { getLocale, getMessages } from 'next-intl/server';
import { cookies } from 'next/headers';
import type { CSSProperties, ReactNode } from 'react';
import { fontArabic, fontSans } from '@/app/fonts';
import { Providers } from '@/app/providers';
import { getCurrentUser } from '@/features/auth/server/get-current-user';
import {
  getLocaleDirection,
  siteConfig,
  baseUrl,
} from '@/features/site/config';
import type { Locale } from '@/features/site/config';
import { THEME_COOKIES, resolveThemeState } from '@/features/theme/theme-state';
import { hexToRgba } from '@/features/theme/theme-tokens';
import { cn } from '@/libs/utils';
import './globals.css';
import './shell.css';

export const metadata: Metadata = {
  metadataBase: new URL(baseUrl),
  title: {
    default: `${siteConfig.appName} — ${siteConfig.tagline}`,
    template: `%s · ${siteConfig.appName}`,
  },
  description: siteConfig.description,
  applicationName: siteConfig.appName,
  authors: [
    { name: siteConfig.organization.name, url: siteConfig.organization.url },
  ],
  creator: siteConfig.organization.name,
  keywords: [
    'admin',
    'dashboard',
    'next.js',
    'antd',
    'formily',
    'oidc',
    'i18n',
    'rbac',
  ],
  alternates: { canonical: '/' },
  openGraph: {
    type: 'website',
    siteName: siteConfig.appName,
    title: `${siteConfig.appName} — ${siteConfig.tagline}`,
    description: siteConfig.description,
    url: baseUrl,
  },
  twitter: {
    card: 'summary_large_image',
    title: `${siteConfig.appName} — ${siteConfig.tagline}`,
    description: siteConfig.description,
  },
  icons: {
    icon: [
      { url: '/favicon.ico', sizes: 'any' },
      { url: '/icon.svg', type: 'image/svg+xml' },
      { url: '/icon.png', type: 'image/png', sizes: '32x32' },
    ],
    apple: [{ url: '/apple-icon.png', sizes: '180x180', type: 'image/png' }],
  },
  manifest: '/manifest.webmanifest',
  robots: { index: true, follow: true },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#f6f7fb' },
    { media: '(prefers-color-scheme: dark)', color: '#0a0c12' },
  ],
};

/**
 * Resolves the "system" theme before first paint.
 *
 * The server can only know an explicit choice (from the cookie); when the
 * preference is `system` the class has to be decided in the browser. Running
 * this inline keeps the decision ahead of paint, which is what removes the
 * white flash for dark-mode users.
 */
function themeScript(): string {
  return `(function(){try{var n='${THEME_COOKIES.theme}';var r=new RegExp('(?:^|; )'+n.replace(/\\./g,'\\\\.')+'=([^;]*)');var m=document.cookie.match(r);var p=m?decodeURIComponent(m[1]):'system';var d=p==='dark'||(p!=='light'&&window.matchMedia('(prefers-color-scheme: dark)').matches);document.documentElement.classList.toggle('dark',d);}catch(e){}})();`;
}

export default async function RootLayout({
  children,
}: {
  children: ReactNode;
}) {
  const [locale, messages, user] = await Promise.all([
    getLocale(),
    getMessages(),
    getCurrentUser(),
  ]);

  const cookieStore = await cookies();
  const themeState = resolveThemeState({
    theme: cookieStore.get(THEME_COOKIES.theme)?.value,
    density: cookieStore.get(THEME_COOKIES.density)?.value,
    accent: cookieStore.get(THEME_COOKIES.accent)?.value,
  });

  const direction = getLocaleDirection(locale as Locale);
  const themeStyle = {
    '--accent': themeState.accent,
    '--accent-soft': hexToRgba(themeState.accent, 0.12),
    '--rail-accent': themeState.accent,
    '--rail-selected-bg': hexToRgba(themeState.accent, 0.16),
  } as CSSProperties;

  return (
    <html
      lang={locale}
      dir={direction}
      className={cn(fontSans.variable, fontArabic.variable)}
      style={themeStyle}
      data-density={themeState.density}
      data-scroll-behavior="smooth"
      suppressHydrationWarning
    >
      <body className="font-sans antialiased">
        {/* Runs before paint; see `themeScript` above. */}
        <script dangerouslySetInnerHTML={{ __html: themeScript() }} />
        <AntdRegistry>
          <Providers
            locale={locale as Locale}
            messages={messages}
            initialUser={user}
            themeState={themeState}
          >
            {children}
          </Providers>
        </AntdRegistry>
      </body>
    </html>
  );
}
