import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { LoginForm } from '@/features/auth/components/login-form';
import { isDemoModeEnabled } from '@/features/auth/demo/accounts';
import {
  getOidcConfig,
  getProviderDisplayName,
  isOidcConfigured,
} from '@/features/auth/oidc/config';
import { sanitizeReturnTo } from '@/features/auth/oidc/transaction';
import { siteConfig } from '@/features/site/config';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('auth');

  return {
    title: `${siteConfig.appName} — ${t('signIn')}`,
    description: siteConfig.description,
    alternates: { canonical: '/' },
  };
}

interface RootLoginPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

/**
 * Root index page `/` of the IAV Agadir institutional backoffice.
 *
 * Anonymous users see the institutional login interface.
 * Authenticated users are automatically redirected to `/dashboard` by `AuthLayout`.
 */
export default async function RootIndexPage({
  searchParams,
}: RootLoginPageProps) {
  const params = await searchParams;

  const ssoEnabled = isOidcConfigured();
  const providerName = ssoEnabled
    ? getProviderDisplayName(getOidcConfig().issuer)
    : 'SSO';

  return (
    <LoginForm
      returnTo={sanitizeReturnTo(first(params.next))}
      errorCode={first(params.error)}
      signedOut={first(params.signedOut) === '1'}
      demoEnabled={isDemoModeEnabled()}
      ssoEnabled={ssoEnabled}
      providerName={providerName}
    />
  );
}
