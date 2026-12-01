'use client';

import {
  LockOutlined,
  MailOutlined,
  QuestionCircleOutlined,
  SafetyCertificateOutlined,
} from '@ant-design/icons';
import { Alert, Button, Card, Divider, Modal, Tag, Typography } from 'antd';
import type { ISchema } from '@formily/json-schema';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useMemo, useRef, useState } from 'react';
import {
  SchemaForm,
  type SchemaFormApi,
} from '@/components/formily/schema-form';
import {
  emailRule,
  minLengthRule,
  requiredRule,
} from '@/components/formily/validators';
import { signInWithPassword, signInWithSso } from '@/features/auth/actions';
import { DEMO_ACCOUNTS } from '@/features/auth/demo/accounts-data';
import { cn } from '@/libs/utils';

export interface LoginFormProps {
  /** Same-origin path to return to after a successful sign-in. */
  returnTo: string;
  /** `?error=` code set by the OIDC callback. */
  errorCode?: string;
  /** `?signedOut=1` — show a neutral "session ended" notice. */
  signedOut?: boolean;
  /** Demo credentials are accepted on this deployment. */
  demoEnabled: boolean;
  /** An OIDC provider is configured. */
  ssoEnabled: boolean;
  /** Provider name for the SSO button (derived from the issuer host). */
  providerName: string;
}

type FailureCode = 'invalid-credentials' | 'missing-config' | 'unexpected';

/**
 * Institutional Sign-in Form for IAV Agadir Backoffice.
 *
 * Uses Formily for schema-driven validation and a Server Action for authentication.
 * Credentials are processed exclusively server-side with HTTP-only cookies.
 */
export function LoginForm({
  returnTo,
  errorCode,
  signedOut,
  demoEnabled,
  ssoEnabled,
  providerName,
}: LoginFormProps) {
  const t = useTranslations('auth');
  const tValidation = useTranslations('validation');
  const router = useRouter();
  const apiRef = useRef<SchemaFormApi>(null);

  const [pending, setPending] = useState<'password' | 'sso' | null>(null);
  const [failure, setFailure] = useState<FailureCode | null>(null);
  const [helpModalOpen, setHelpModalOpen] = useState(false);

  const schema = useMemo<ISchema>(() => {
    const s = (key: string) => t(key as Parameters<typeof t>[0]);
    const v = (key: string) =>
      tValidation(key as Parameters<typeof tValidation>[0]);
    return {
      type: 'object',
      properties: {
        email: {
          type: 'string',
          title: s('email'),
          required: true,
          'x-decorator': 'FormItem',
          'x-component': 'Input',
          'x-component-props': {
            prefix: <MailOutlined className="text-slate-400" />,
            placeholder: s('emailPlaceholder'),
            autoComplete: 'email',
            size: 'large',
          },
          'x-validator': [requiredRule(v('required')), emailRule(v('email'))],
        },
        password: {
          type: 'string',
          title: s('password'),
          required: true,
          'x-decorator': 'FormItem',
          'x-component': 'Password',
          'x-component-props': {
            prefix: <LockOutlined className="text-slate-400" />,
            placeholder: s('passwordPlaceholder'),
            autoComplete: 'current-password',
            size: 'large',
            visibilityToggle: true,
          },
          'x-validator': [
            requiredRule(v('required')),
            minLengthRule(8, v('password')),
          ],
        },
        remember: {
          type: 'boolean',
          title: s('remember'),
          default: true,
          'x-decorator': 'FormItem',
          'x-component': 'Checkbox',
        },
      },
    };
  }, [t, tValidation]);

  const errorMessage: string | null = failure
    ? failure === 'invalid-credentials'
      ? t('invalidCredentials')
      : failure === 'missing-config'
        ? t('missingConfig')
        : t('genericError')
    : errorCode
      ? t('errorDescription')
      : null;

  const submitPassword = async (values: Record<string, unknown>) => {
    setPending('password');
    setFailure(null);
    const result = await signInWithPassword({
      email: String(values.email ?? ''),
      password: String(values.password ?? ''),
      remember: Boolean(values.remember),
      returnTo,
    });
    setPending(null);
    if (result.ok) {
      router.replace(result.redirectTo);
      router.refresh();
      return;
    }
    setFailure(result.code);
  };

  const submitSso = async () => {
    setPending('sso');
    setFailure(null);
    const result = await signInWithSso(returnTo);
    if (result.ok) {
      window.location.assign(result.url);
      return;
    }
    setPending(null);
    setFailure(result.code === 'sso-disabled' ? 'missing-config' : result.code);
  };

  return (
    <>
      <Card
        className="border-slate-200/80 shadow-sm dark:border-slate-800 dark:bg-slate-900/90"
        styles={{ body: { padding: '20px 24px' } }}
      >
        <div className="mb-4">
          <Typography.Title
            level={3}
            className="!mb-1 !text-xl !font-bold tracking-tight"
          >
            {t('signInTitle')}
          </Typography.Title>
          <Typography.Paragraph
            type="secondary"
            className="!mb-0 !text-xs !leading-relaxed"
          >
            {t('signInSubtitle')}
          </Typography.Paragraph>
        </div>

        {signedOut ? (
          <Alert
            type="info"
            showIcon
            className="!mb-3"
            message={t('signOut')}
            description={t('sessionExpired')}
          />
        ) : null}

        {errorMessage ? (
          <Alert
            type="error"
            showIcon
            className="!mb-3"
            message={t('errorTitle')}
            description={errorMessage}
          />
        ) : null}

        <SchemaForm
          apiRef={apiRef}
          schema={schema}
          initialValues={{ remember: true }}
          onSubmit={submitPassword}
        />

        <Button
          block
          size="large"
          type="primary"
          className="!mt-1 !h-10 !border-emerald-700 !bg-emerald-700 !text-sm !font-medium shadow-xs hover:!border-emerald-800 hover:!bg-emerald-800"
          loading={pending === 'password'}
          onClick={() => apiRef.current?.submit()}
        >
          {pending === 'password' ? t('submitting') : t('submit')}
        </Button>

        <div className="mt-2 flex items-center justify-between">
          <Button
            type="link"
            size="small"
            icon={<QuestionCircleOutlined />}
            onClick={() => setHelpModalOpen(true)}
            className="!px-0 !text-xs !text-slate-500 hover:!text-emerald-700 dark:!text-slate-400"
          >
            {t('forgot')}
          </Button>
          <span className="text-[11px] text-slate-400">TLS 1.3 Sécurisé</span>
        </div>

        {ssoEnabled ? (
          <>
            <Divider plain className="!my-3 !text-xs !text-slate-400">
              {t('or')}
            </Divider>
            <div className="mb-1">
              <Button
                block
                size="large"
                loading={pending === 'sso'}
                onClick={() => void submitSso()}
              >
                {t('signInWithSso', { provider: providerName })}
              </Button>
            </div>
          </>
        ) : null}

        {demoEnabled ? (
          <div className="mt-3.5 rounded-lg border border-dashed border-emerald-600/30 bg-emerald-50/30 p-2.5 dark:border-emerald-500/30 dark:bg-emerald-950/20">
            <div className="mb-2 flex items-center justify-between">
              <Tag
                color="success"
                className="!m-0 !border-emerald-300 !text-[10px] !font-semibold dark:!border-emerald-800"
              >
                {t('demoTitle')}
              </Tag>
              <span className="text-[10px] font-medium text-emerald-700 dark:text-emerald-400">
                EPSA Agadir
              </span>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {DEMO_ACCOUNTS.slice(0, 4).map((account) => {
                const roleLabel =
                  account.role === 'DIRECTEUR' || account.role === 'admin'
                    ? 'Directeur (EPSA)'
                    : account.role === 'RESPONSABLE_PEDAGOGIQUE'
                      ? 'Resp. Pédagogique'
                      : account.role === 'AGENT_SCOLARITE'
                        ? 'Agent Scolarité'
                        : 'Membre du Jury';

                return (
                  <button
                    key={account.email}
                    type="button"
                    onClick={() =>
                      apiRef.current?.setValues({
                        email: account.email,
                        password: account.password,
                        remember: true,
                      })
                    }
                    className={cn(
                      'flex items-center justify-between rounded-md border border-slate-200/90 bg-white px-2 py-1.5 text-start transition-all',
                      'hover:border-emerald-600 hover:shadow-xs active:scale-[0.98]',
                      'dark:border-slate-800 dark:bg-slate-800/80 dark:hover:border-emerald-500',
                    )}
                  >
                    <span className="truncate text-[11px] font-medium text-slate-800 dark:text-slate-100">
                      {roleLabel}
                    </span>
                    <span className="ms-1 text-[10px] text-emerald-600 dark:text-emerald-400">
                      →
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        ) : null}
      </Card>

      {/* Institutional Assistance Modal */}
      <Modal
        open={helpModalOpen}
        onCancel={() => setHelpModalOpen(false)}
        footer={[
          <Button
            key="close"
            type="primary"
            onClick={() => setHelpModalOpen(false)}
            className="!bg-emerald-700"
          >
            Fermer
          </Button>,
        ]}
        title={
          <div className="flex items-center gap-2 text-slate-900 dark:text-white">
            <SafetyCertificateOutlined className="text-emerald-600" />
            <span>{t('forgotModalTitle')}</span>
          </div>
        }
      >
        <div className="py-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
          <p>{t('forgotModalContent')}</p>
          <div className="mt-4 rounded-lg bg-slate-50 p-3 text-xs text-slate-700 dark:bg-slate-800 dark:text-slate-200">
            <p>
              <strong>Support Informatique & Système d'Information :</strong>
            </p>
            <p className="mt-0.5">
              📧 Email :{' '}
              <a
                href="mailto:contact@epsa.ac.ma"
                className="text-emerald-600 underline"
              >
                contact@epsa.ac.ma
              </a>
            </p>
            <p className="mt-0.5">
              📍 École Polytechnique des Sciences Agronomiques d'Agadir (EPSA)
            </p>
            <p className="mt-0.5">
              Km 2, Route d'Azrou, BP 121, Ait Melloul, Agadir
            </p>
          </div>
        </div>
      </Modal>
    </>
  );
}
