'use client';

import {
  KeyOutlined,
  LaptopOutlined,
  MobileOutlined,
  SafetyOutlined,
} from '@ant-design/icons';
import { Button, Card, Popconfirm, Table, Tag, Tooltip } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { useTranslations } from 'next-intl';
import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { PageHeader, Section } from '@/components/shared/page-header';
import { StatusTag } from '@/components/shared/status-tag';
import { useAuth } from '@/features/auth/hooks/auth-provider';
import { useActiveLocale } from '@/features/i18n/use-locale';
import { formatRelativeTime } from '@/libs/format/date';

interface SessionRow {
  id: string;
  device: string;
  icon: 'laptop' | 'mobile';
  location: string;
  signedInAt: string;
  current: boolean;
}

const BASE_TIME = Date.UTC(2026, 9, 15, 7, 30, 0);

const INITIAL_SESSIONS: readonly SessionRow[] = [
  {
    id: 's1',
    device: 'macOS · Chrome 141',
    icon: 'laptop',
    location: 'Paris, France',
    signedInAt: new Date(BASE_TIME).toISOString(),
    current: true,
  },
  {
    id: 's2',
    device: 'iPhone · Safari',
    icon: 'mobile',
    location: 'Lyon, France',
    signedInAt: new Date(BASE_TIME - 26 * 3_600_000).toISOString(),
    current: false,
  },
  {
    id: 's3',
    device: 'Windows · Edge',
    icon: 'laptop',
    location: 'Berlin, Germany',
    signedInAt: new Date(BASE_TIME - 4 * 86_400_000).toISOString(),
    current: false,
  },
];

/**
 * Security settings. Identity-provider concerns (password, MFA) are surfaced
 * read-only with a link back to the IdP, because this app never owns the
 * credentials. Sessions are local demo rows so the revoke flow is visible.
 */
export function SecuritySettings() {
  const t = useTranslations('settings.security');
  const tCommon = useTranslations('common');
  const locale = useActiveLocale();
  const { user } = useAuth();
  const [sessions, setSessions] = useState<SessionRow[]>([...INITIAL_SESSIONS]);

  const revoke = (id: string) => {
    setSessions((previous) => previous.filter((session) => session.id !== id));
    toast.success(t('revoke'));
  };

  const columns = useMemo<ColumnsType<SessionRow>>(
    () => [
      {
        title: t('device'),
        dataIndex: 'device',
        key: 'device',
        render: (device: string, row) => (
          <div className="flex items-center gap-2">
            {row.icon === 'mobile' ? <MobileOutlined /> : <LaptopOutlined />}
            <span className="text-sm">{device}</span>
            {row.current ? (
              <StatusTag tone="success">{t('current')}</StatusTag>
            ) : null}
          </div>
        ),
      },
      {
        title: t('location'),
        dataIndex: 'location',
        key: 'location',
        responsive: ['sm'],
      },
      {
        title: t('signedInAt'),
        dataIndex: 'signedInAt',
        key: 'signedInAt',
        responsive: ['md'],
        render: (value: string) => formatRelativeTime(value, locale),
      },
      {
        title: tCommon('actions'),
        key: 'actions',
        align: 'end',
        width: 120,
        render: (_value, row) =>
          row.current ? null : (
            <Popconfirm
              title={t('revoke')}
              onConfirm={() => revoke(row.id)}
              okText={tCommon('confirm')}
              cancelText={tCommon('cancel')}
            >
              <Button size="small" color="danger" variant="text">
                {t('revoke')}
              </Button>
            </Popconfirm>
          ),
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [t, tCommon, locale, sessions],
  );

  return (
    <>
      <PageHeader title={t('title')} description={t('description')} />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card
          title={
            <span className="flex items-center gap-2 text-sm font-semibold">
              <KeyOutlined />
              {t('changePassword')}
            </span>
          }
        >
          <p className="text-sm text-black/60 dark:text-white/60">
            {t('passwordManagedBy')}
          </p>
          <Tooltip title={t('managedBy', { issuer: user?.issuer ?? 'OIDC' })}>
            <Button className="!mt-3" disabled icon={<KeyOutlined />}>
              {t('changePassword')}
            </Button>
          </Tooltip>
        </Card>

        <Card
          title={
            <span className="flex items-center gap-2 text-sm font-semibold">
              <SafetyOutlined />
              {t('twoFactor')}
            </span>
          }
          extra={
            <Button
              size="small"
              color="primary"
              variant="solid"
              onClick={() => toast.success(t('twoFactor'))}
            >
              {t('enable')}
            </Button>
          }
        >
          <p className="text-sm text-black/60 dark:text-white/60">
            {t('twoFactorDescription')}
          </p>
          <div className="mt-3">
            <Tag variant="filled" color="warning">
              {tCommon('disabled')}
            </Tag>
          </div>
        </Card>
      </div>

      <div className="mt-4">
        <Section
          title={t('sessions')}
          description={t('lastSignIn')}
          extra={
            sessions.some((session) => !session.current) ? (
              <Button
                size="small"
                onClick={() => {
                  setSessions((previous) =>
                    previous.filter((session) => session.current),
                  );
                  toast.success(t('revokeAll'));
                }}
              >
                {t('revokeAll')}
              </Button>
            ) : undefined
          }
          flush
        >
          <Table<SessionRow>
            rowKey="id"
            size="medium"
            pagination={false}
            columns={columns}
            dataSource={sessions}
          />
        </Section>
      </div>
    </>
  );
}
