'use client';

import {
  BellOutlined,
  CheckCircleOutlined,
  CloudServerOutlined,
  ExportOutlined,
  SafetyCertificateOutlined,
  UserAddOutlined,
} from '@ant-design/icons';
import { Badge, Button, Dropdown, Empty, Skeleton, Tooltip } from 'antd';
import { useTranslations } from 'next-intl';
import { useCallback, useMemo, type ComponentType } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useActiveLocale } from '@/features/i18n/use-locale';
import {
  markReadLocally,
  notificationsService,
  NOTIFICATIONS_RESOURCE,
  type Notification,
  type NotificationFeed,
  type NotificationKind,
} from '@/features/notifications/service';
import { apiKeys } from '@/libs/api/keys';
import { useApiMutation, useApiQuery } from '@/libs/api/queries';
import { formatRelativeTime } from '@/libs/format/date';
import { cn } from '@/libs/utils';

/** Presentation per kind — the feed itself only carries the kind. */
const KINDS: Record<NotificationKind, { Icon: ComponentType; tone: string }> = {
  invite: {
    Icon: UserAddOutlined,
    tone: 'bg-emerald-500/14 text-emerald-600 dark:text-emerald-400',
  },
  sso: {
    Icon: SafetyCertificateOutlined,
    tone: 'bg-sky-500/14 text-sky-600 dark:text-sky-400',
  },
  deploy: {
    Icon: CloudServerOutlined,
    tone: 'bg-amber-500/16 text-amber-700 dark:text-amber-400',
  },
  security: {
    Icon: SafetyCertificateOutlined,
    tone: 'bg-rose-500/14 text-rose-600 dark:text-rose-400',
  },
  export: {
    Icon: ExportOutlined,
    tone: 'bg-violet-500/14 text-violet-600 dark:text-violet-400',
  },
};

/**
 * Bell trigger with the unread count and the feed.
 *
 * The feed is a real query: it polls (a push channel is the better transport,
 * but polling is the portable default and shows where the subscription would
 * go), marking read is an optimistic mutation — the badge and the dot clear on
 * click and roll back if the call fails — and the popover renders the loading
 * and empty states the static list never had to.
 */
export function NotificationsMenu() {
  const t = useTranslations('notifications');
  const tApp = useTranslations('app');
  const locale = useActiveLocale();
  const queryClient = useQueryClient();
  const feedKey = useMemo(() => apiKeys.list(NOTIFICATIONS_RESOURCE), []);

  const query = useApiQuery(feedKey, () => notificationsService.list(), {
    refetchInterval: 30_000,
  });

  const markRead = useApiMutation(
    (ids: readonly string[] | 'all') => notificationsService.markRead(ids),
    {
      invalidate: apiKeys.all(NOTIFICATIONS_RESOURCE),
      // Only the bulk action talks back; a single row clearing is feedback
      // enough on its own.
      success: (_data, ids) => (ids === 'all' ? t('allRead') : undefined),
      onMutate: async (ids) => {
        await queryClient.cancelQueries({ queryKey: feedKey });
        const previous = queryClient.getQueryData<NotificationFeed>(feedKey);
        if (previous) {
          queryClient.setQueryData(feedKey, markReadLocally(previous, ids));
        }
        return { previous };
      },
      onError: (_error, _ids, context) => {
        const previous = (
          context as { previous?: NotificationFeed } | undefined
        )?.previous;
        if (previous) queryClient.setQueryData(feedKey, previous);
      },
    },
  );

  const items = query.data?.items ?? [];
  const unread = query.data?.unread ?? 0;

  const openItem = useCallback(
    (item: Notification) => {
      if (!item.read) markRead.mutate([item.id]);
    },
    [markRead],
  );

  const popup = (
    <div className="w-80 overflow-hidden rounded-xl border border-black/8 bg-[var(--surface)] shadow-xl dark:border-white/10">
      <div className="flex items-center justify-between border-b border-black/6 px-3 py-2.5 dark:border-white/8">
        <span className="text-sm font-semibold">{t('title')}</span>
        {unread > 0 ? (
          <Button
            type="link"
            size="small"
            loading={markRead.isPending}
            onClick={() => markRead.mutate('all')}
          >
            {t('markAllRead')}
          </Button>
        ) : null}
      </div>

      {query.isPending ? (
        <div className="px-3 py-3">
          <Skeleton active paragraph={{ rows: 3 }} title={false} />
        </div>
      ) : items.length === 0 ? (
        <Empty
          image={Empty.PRESENTED_IMAGE_SIMPLE}
          description={t('empty')}
          className="!my-4 !py-2"
        />
      ) : (
        <ul className="max-h-80 overflow-y-auto py-1">
          {items.map((item) => {
            const { Icon, tone } = KINDS[item.kind];
            return (
              <li key={item.id}>
                <button
                  type="button"
                  onClick={() => openItem(item)}
                  className="flex w-full items-start gap-3 px-3 py-2.5 text-start transition-colors hover:bg-black/4 dark:hover:bg-white/6"
                >
                  <span
                    className={cn(
                      'mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg text-sm',
                      tone,
                    )}
                  >
                    <Icon />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2">
                      <span className="truncate text-sm font-medium">
                        {t(`items.${item.kind}.title`)}
                      </span>
                      {item.read ? null : (
                        <span
                          className="size-1.5 shrink-0 rounded-full bg-[var(--accent)]"
                          aria-label={t('unreadLabel')}
                        />
                      )}
                    </span>
                    <span className="mt-0.5 block text-xs leading-snug text-black/55 dark:text-white/55">
                      {t(`items.${item.kind}.description`)}
                    </span>
                    <span className="mt-1 block text-[11px] text-black/40 dark:text-white/40">
                      {formatRelativeTime(item.createdAt, locale)}
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}

      <div className="flex items-center justify-center gap-1 border-t border-black/6 py-1.5 text-xs text-black/45 dark:border-white/8 dark:text-white/45">
        <CheckCircleOutlined />
        <span>{t('viewAll')}</span>
      </div>
    </div>
  );

  return (
    <Dropdown
      trigger={['click']}
      placement="bottomRight"
      popupRender={() => popup}
    >
      <Tooltip title={tApp('notifications')}>
        <Badge count={unread} size="small" offset={[-2, 2]}>
          <Button
            type="text"
            aria-label={tApp('notifications')}
            icon={<BellOutlined className="!text-base" />}
          />
        </Badge>
      </Tooltip>
    </Dropdown>
  );
}
