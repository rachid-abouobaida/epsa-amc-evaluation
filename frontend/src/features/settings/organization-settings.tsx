'use client';

import { SaveOutlined } from '@ant-design/icons';
import { Button } from 'antd';
import type { ISchema } from '@formily/json-schema';
import { useTranslations } from 'next-intl';
import { useMemo, useRef } from 'react';
import { toast } from 'sonner';
import {
  SchemaForm,
  type SchemaFormApi,
} from '@/components/formily/schema-form';
import { emailRule, requiredRule } from '@/components/formily/validators';
import { Can } from '@/components/shared/can';
import { PageHeader, Section } from '@/components/shared/page-header';
import { USER_ROLES } from '@/features/auth/rbac/permissions';
import { localeOptions, siteConfig } from '@/features/site/config';

/**
 * Organization settings. The save button is wrapped in `<Can>`: the page itself
 * is already guarded server-side (`requirePermission('settings.manage')`), and
 * the client gate just avoids offering an action the user cannot complete.
 */
export function OrganizationSettings() {
  const t = useTranslations('settings.organization');
  const tRoles = useTranslations('users.role');
  const tCommon = useTranslations('common');
  const tValidation = useTranslations('validation');
  const apiRef = useRef<SchemaFormApi>(null);

  const schema = useMemo<ISchema>(() => {
    const s = (key: string) => t(key as Parameters<typeof t>[0]);
    return {
      type: 'object',
      properties: {
        grid: {
          type: 'void',
          'x-component': 'FormGrid',
          'x-component-props': { maxColumns: 2 },
          properties: {
            name: {
              type: 'string',
              title: s('name'),
              required: true,
              'x-decorator': 'FormItem',
              'x-component': 'Input',
              'x-validator': requiredRule(
                tValidation('required' as Parameters<typeof tValidation>[0]),
              ),
            },
            slug: {
              type: 'string',
              title: s('slug'),
              required: true,
              'x-decorator': 'FormItem',
              'x-component': 'Input',
              'x-validator': requiredRule(
                tValidation('required' as Parameters<typeof tValidation>[0]),
              ),
            },
            domain: {
              type: 'string',
              title: s('domain'),
              'x-decorator': 'FormItem',
              'x-component': 'Input',
              'x-validator': emailRule(
                tValidation('email' as Parameters<typeof tValidation>[0]),
              ),
            },
            defaultLocale: {
              type: 'string',
              title: s('defaultLocale'),
              'x-decorator': 'FormItem',
              'x-component': 'Select',
              enum: localeOptions.map((option) => ({
                label: `${option.flag} ${option.label}`,
                value: option.value,
              })),
            },
            defaultRole: {
              type: 'string',
              title: s('defaultRole'),
              'x-decorator': 'FormItem',
              'x-component': 'Select',
              enum: USER_ROLES.map((role) => ({
                label: tRoles(role),
                value: role,
              })),
            },
            allowInvites: {
              type: 'boolean',
              title: s('allowInvites'),
              default: true,
              'x-decorator': 'FormItem',
              'x-component': 'Switch',
            },
          },
        },
      },
    };
  }, [t, tRoles, tValidation]);

  return (
    <>
      <PageHeader
        title={t('title')}
        description={t('description')}
        extra={
          <Can permission="settings.manage">
            <Button
              color="primary"
              variant="solid"
              icon={<SaveOutlined />}
              onClick={() => apiRef.current?.submit()}
            >
              {tCommon('save')}
            </Button>
          </Can>
        }
      />

      <Section title={t('title')} description={t('description')}>
        <SchemaForm
          apiRef={apiRef}
          schema={schema}
          initialValues={{
            name: siteConfig.organization.name,
            slug: 'acme',
            domain: 'example.com',
            defaultLocale: siteConfig.languages.default,
            defaultRole: 'member',
            allowInvites: true,
          }}
          onSubmit={() => {
            toast.success(t('saved'));
          }}
        />
      </Section>
    </>
  );
}
