'use client';

import { Button, Card, Result } from 'antd';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { PageHeader } from '@/components/shared/page-header';

/** antd `Result` presets used here — `warning` stands in for the 400. */
export type ErrorPageStatus = 'warning' | '403' | '404' | '500';

export interface ErrorPageProps {
  status: ErrorPageStatus;
  /** HTTP code rendered as the headline (e.g. `404`). */
  code: string;
  /** Translated explanation shown under the code. */
  description: string;
}

/**
 * In-shell error screen.
 *
 * The framework-level boundaries (`src/app/error.tsx`, `not-found.tsx`,
 * `forbidden/page.tsx`) render *outside* the console; this is the content-area
 * variant, so the rail, topbar and breadcrumbs stay on screen. It powers the
 * error-page showroom (`/errors/{400,403,404,500}`) and is the drop-in surface
 * for any screen that wants an error state without losing the shell.
 *
 * A single **Back** action is rendered: it returns to the previous screen, or to
 * the dashboard when there is no history (e.g. the page was opened directly).
 */
export function ErrorPage({ status, code, description }: ErrorPageProps) {
  const t = useTranslations('errors');
  const router = useRouter();

  const handleBack = () => {
    // A direct load or a fresh tab has no history to return to, so fall back to
    // the dashboard instead of leaving a dead button.
    if (typeof window !== 'undefined' && window.history.length > 1) {
      router.back();
    } else {
      router.push('/dashboard');
    }
  };

  return (
    <>
      <PageHeader title={t('pages.title')} description={t('pages.intro')} />
      <Card>
        <Result
          status={status}
          title={code}
          subTitle={description}
          extra={
            <Button color="primary" variant="solid" onClick={handleBack}>
              {t('goBack')}
            </Button>
          }
        />
      </Card>
    </>
  );
}
