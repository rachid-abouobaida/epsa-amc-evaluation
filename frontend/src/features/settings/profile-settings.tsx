'use client';

import { SaveOutlined } from '@ant-design/icons';
import { Avatar, Button, Card, Tag } from 'antd';
import type { ISchema } from '@formily/json-schema';
import { useTranslations } from 'next-intl';
import { useMemo, useRef } from 'react';
import { toast } from 'sonner';
import {
  SchemaForm,
  type SchemaFormApi,
} from '@/components/formily/schema-form';
import { emailRule, requiredRule } from '@/components/formily/validators';
import { PageHeader, Section } from '@/components/shared/page-header';
import { StatusTag } from '@/components/shared/status-tag';
import { useAuth } from '@/features/auth/hooks/auth-provider';
import { useActiveLocale } from '@/features/i18n/use-locale';
import { getLocaleDefinition } from '@/features/site/config';
import { initialsOf } from '@/libs/utils';

const TIMEZONES = [
  'Europe/Paris',
  'Europe/London',
  'Africa/Casablanca',
  'America/New_York',
  'Asia/Dubai',
  'Asia/Tokyo',
] as const;

/** Profile settings: editable identity fields plus a read-only session summary. */
export function ProfileSettings() {
  const t = useTranslations('settings.profile');
  const tCommon = useTranslations('common');
  const tApp = useTranslations('app');
  const tRoles = useTranslations('users.role');
  const tValidation = useTranslations('validation');
  const { user } = useAuth();
  const locale = useActiveLocale();
  const apiRef = useRef<SchemaFormApi>(null);

  const [firstName = '', ...rest] = (user?.name ?? '').split(' ');
  const lastName = rest.join(' ');

  const schema = useMemo<ISchema>(() => {
    const s = (key: string) => t(key as Parameters<typeof t>[0]);
    const v = (key: string) =>
      tValidation(key as Parameters<typeof tValidation>[0]);
    return {
      type: 'object',
      properties: {
        grid: {
          type: 'void',
          'x-component': 'FormGrid',
          'x-component-props': { maxColumns: 2 },
          properties: {
            firstName: {
              type: 'string',
              title: s('firstName'),
              required: true,
              'x-decorator': 'FormItem',
              'x-component': 'Input',
              'x-validator': requiredRule(v('required')),
            },
            lastName: {
              type: 'string',
              title: s('lastName'),
              required: true,
              'x-decorator': 'FormItem',
              'x-component': 'Input',
              'x-validator': requiredRule(v('required')),
            },
            email: {
              type: 'string',
              title: s('email'),
              required: true,
              'x-decorator': 'FormItem',
              'x-decorator-props': { tooltip: s('description') },
              'x-component': 'Input',
              'x-component-props': { disabled: true },
              'x-validator': [
                requiredRule(v('required')),
                emailRule(v('email')),
              ],
            },
            jobTitle: {
              type: 'string',
              title: s('jobTitle'),
              'x-decorator': 'FormItem',
              'x-component': 'Input',
            },
            phone: {
              type: 'string',
              title: s('phone'),
              'x-decorator': 'FormItem',
              'x-component': 'Input',
            },
            timezone: {
              type: 'string',
              title: s('timezone'),
              'x-decorator': 'FormItem',
              'x-component': 'Select',
              'x-component-props': { showSearch: true },
              enum: TIMEZONES.map((zone) => ({ label: zone, value: zone })),
            },
            bio: {
              type: 'string',
              title: s('bio'),
              'x-decorator': 'FormItem',
              'x-decorator-props': { gridSpan: 2 },
              'x-component': 'Input.TextArea',
              'x-component-props': {
                rows: 4,
                maxLength: 280,
                showCount: true,
                placeholder: s('bioPlaceholder'),
              },
            },
          },
        },
      },
    };
  }, [t, tValidation]);

  return (
    <>
      <PageHeader
        title={t('title')}
        description={t('description')}
        extra={
          <Button
            color="primary"
            variant="solid"
            icon={<SaveOutlined />}
            onClick={() => apiRef.current?.submit()}
          >
            {tCommon('save')}
          </Button>
        }
      />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <Section title={t('title')} description={t('description')}>
            <SchemaForm
              apiRef={apiRef}
              schema={schema}
              initialValues={{
                firstName,
                lastName,
                email: user?.email ?? '',
                jobTitle: '',
                phone: '',
                timezone: 'Europe/Paris',
                bio: '',
              }}
              onSubmit={() => {
                toast.success(t('saved'));
              }}
            />
          </Section>
        </div>

        <Card className="h-fit" title={tApp('viewProfile')}>
          <div className="flex flex-col items-center gap-3 py-2 text-center">
            <Avatar
              size={72}
              className="!bg-[var(--accent-soft)] !text-2xl !text-[var(--accent)]"
            >
              {initialsOf(user?.name ?? user?.email ?? '')}
            </Avatar>
            <div>
              <p className="text-base font-semibold">
                {user?.name ?? user?.email}
              </p>
              <p className="text-xs text-black/50 dark:text-white/50">
                {user?.email}
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2">
              {user ? (
                <Tag variant="filled" className="!m-0 !border-0">
                  {tRoles(user.role)}
                </Tag>
              ) : null}
              <StatusTag tone={user?.authMethod === 'oidc' ? 'accent' : 'info'}>
                {user?.authMethod === 'oidc' ? 'OIDC' : 'Demo'}
              </StatusTag>
              <StatusTag tone="neutral">
                {getLocaleDefinition(locale).nativeName}
              </StatusTag>
            </div>
            {user?.issuer ? (
              <p className="text-[11px] text-black/40 dark:text-white/40">
                {user.issuer}
              </p>
            ) : null}
          </div>
        </Card>
      </div>
    </>
  );
}
