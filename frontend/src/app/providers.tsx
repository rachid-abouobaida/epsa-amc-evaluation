'use client';

import { AntdRegistry } from '@ant-design/nextjs-registry';
import { QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider, type AbstractIntlMessages } from 'next-intl';
import { useState, type ReactNode } from 'react';
import { AppToaster } from '@/components/shared/app-toaster';
import { QueryErrorBridge } from '@/components/shared/query-error-bridge';
import { AuthProvider } from '@/features/auth/hooks/auth-provider';
import type { AuthUser } from '@/features/auth/types';
import { TIME_ZONE, type Locale } from '@/features/i18n/routing';
import type { ThemeState } from '@/features/theme/theme-state';
import { ThemeProvider } from '@/features/theme/theme-provider';
import { getQueryClient } from '@/libs/query-client';

export interface ProvidersProps {
  children: ReactNode;
  locale: Locale;
  messages: AbstractIntlMessages;
  /** Resolved on the server so the first paint knows who is signed in. */
  initialUser: AuthUser | null;
  /** Theme preferences parsed from cookies during SSR (no flash). */
  themeState: ThemeState;
}

/**
 * The single client boundary of the app, mounted once in the root layout.
 *
 * Order matters: the antd registry collects the CSS-in-JS antd generates during
 * SSR (no style flash), the theme provider configures antd and direction, then
 * auth and data fetching become available to every screen.
 */
export function Providers({
  children,
  locale,
  messages,
  initialUser,
  themeState,
}: ProvidersProps) {
  // `useState` keeps one client instance for the lifetime of the tree. Reading
  // it during render instead would hand React a *different* client on the
  // server than the one the browser hydrates with, which breaks any route that
  // prefetches on the server (see `HydrationBoundary` in the users page).
  const [queryClient] = useState(() => getQueryClient());

  return (
    <AntdRegistry>
      <NextIntlClientProvider
        locale={locale}
        messages={messages}
        timeZone={TIME_ZONE}
      >
        <ThemeProvider initialState={themeState}>
          <QueryClientProvider client={queryClient}>
            <QueryErrorBridge />
            <AuthProvider initialUser={initialUser}>
              {children}
              <AppToaster />
            </AuthProvider>
          </QueryClientProvider>
        </ThemeProvider>
      </NextIntlClientProvider>
    </AntdRegistry>
  );
}
