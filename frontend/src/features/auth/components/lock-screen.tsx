'use client';

import { LockOutlined, UserOutlined } from '@ant-design/icons';
import { Avatar, Button, Card, Typography } from 'antd';
import type { ISchema } from '@formily/json-schema';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import {
  SchemaForm,
  type SchemaFormApi,
} from '@/components/formily/schema-form';
import { requiredRule } from '@/components/formily/validators';
import { useAuth } from '@/features/auth/hooks/auth-provider';

/**
 * Lock screen.
 *
 * Locking keeps the session alive but blanks the console for the moments you
 * step away from a shared machine (the shell redirects here via `LockGate`).
 * It is a *privacy latch*, not a re-authentication: the password field is a
 * deliberate speed bump, and the real session is untouched. Unlocking restores
 * the shell; "not you?" signs the session out entirely.
 *
 * Rendered inside the two-column `AuthShell`, matching the sign-in screen.
 */
export function LockScreen() {
  const t = useTranslations('auth');
  const tValidation = useTranslations('validation');
  const router = useRouter();
  const { user, unlock, signOut, isSigningOut } = useAuth();
  const apiRef = useRef<SchemaFormApi>(null);
  const [unlocking, setUnlocking] = useState(false);

  // An anonymous visitor (or an expired session) has nothing to unlock.
  useEffect(() => {
    if (!user) router.replace('/login');
  }, [user, router]);

  const schema = useMemo<ISchema>(() => {
    const s = (key: string) => t(key as Parameters<typeof t>[0]);
    const v = (key: string) =>
      tValidation(key as Parameters<typeof tValidation>[0]);
    return {
      type: 'object',
      properties: {
        password: {
          type: 'string',
          title: s('password'),
          required: true,
          'x-decorator': 'FormItem',
          'x-component': 'Password',
          'x-component-props': {
            prefix: <LockOutlined />,
            placeholder: s('passwordPlaceholder'),
            autoComplete: 'current-password',
            size: 'large',
            autoFocus: true,
          },
          'x-validator': [requiredRule(v('required'))],
        },
      },
    };
  }, [t, tValidation]);

  if (!user) return null;

  const handleUnlock = () => {
    setUnlocking(true);
    unlock();
    toast.success(t('welcomeBack'));
    router.replace('/dashboard');
  };

  return (
    <Card
      className="!border-black/6 dark:!border-white/8"
      styles={{ body: { padding: 24 } }}
    >
      <Typography.Text className="!text-[11px] !font-semibold !tracking-wider !uppercase">
        {t('signedInAs')}
      </Typography.Text>
      <Typography.Title level={2} className="!mt-2 !mb-1 !text-2xl">
        {t('lockTitle')}
      </Typography.Title>
      <Typography.Paragraph type="secondary" className="!mb-5 !text-sm">
        {t('lockSubtitle')}
      </Typography.Paragraph>

      <div className="mb-4 flex items-center gap-3">
        <Avatar
          size={44}
          style={{ backgroundColor: 'var(--accent)' }}
          icon={<UserOutlined />}
        />
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold">
            {user.name ?? user.email}
          </p>
          <p className="truncate text-xs text-black/55 dark:text-white/55">
            {user.email}
          </p>
        </div>
      </div>

      <SchemaForm apiRef={apiRef} schema={schema} onSubmit={handleUnlock} />

      <Button
        block
        size="large"
        color="primary"
        variant="solid"
        className="!mt-2"
        loading={unlocking}
        onClick={() => apiRef.current?.submit()}
      >
        {unlocking ? t('unlocking') : t('unlock')}
      </Button>

      <p className="mt-4 text-center text-xs text-black/55 dark:text-white/55">
        <Button
          type="link"
          size="small"
          className="!px-0"
          loading={isSigningOut}
          onClick={() => signOut()}
        >
          {t('notYou')}
        </Button>
      </p>
    </Card>
  );
}
