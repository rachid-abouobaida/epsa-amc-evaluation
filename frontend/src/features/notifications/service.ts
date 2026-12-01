import { ApiError } from '@/libs/api/api-error';
import { sortRows } from '@/libs/api/sort';

/** The kinds the feed knows about; each one is translated under `items.<kind>`. */
export const NOTIFICATION_KINDS = [
  'invite',
  'sso',
  'deploy',
  'security',
  'export',
] as const;

export type NotificationKind = (typeof NOTIFICATION_KINDS)[number];

export interface Notification {
  id: string;
  kind: NotificationKind;
  read: boolean;
  /** ISO timestamp. */
  createdAt: string;
}

export interface NotificationFeed {
  /** Newest first. */
  items: Notification[];
  /**
   * Unread across the whole feed. Kept beside the list because a real endpoint
   * pages the items but the bell still has to show the real total.
   */
  unread: number;
}

const MINUTE = 60_000;
const now = Date.now();

/**
 * A small starting feed, newest first. Timestamps are relative to load so the
 * "in 3 minutes" relative labels stay plausible in the demo.
 */
const SEED: readonly Notification[] = [
  {
    id: 'ntf_001',
    kind: 'invite',
    read: false,
    createdAt: new Date(now - 4 * MINUTE).toISOString(),
  },
  {
    id: 'ntf_002',
    kind: 'security',
    read: false,
    createdAt: new Date(now - 42 * MINUTE).toISOString(),
  },
  {
    id: 'ntf_003',
    kind: 'sso',
    read: true,
    createdAt: new Date(now - 5 * 60 * MINUTE).toISOString(),
  },
  {
    id: 'ntf_004',
    kind: 'export',
    read: true,
    createdAt: new Date(now - 26 * 60 * MINUTE).toISOString(),
  },
  {
    id: 'ntf_005',
    kind: 'deploy',
    read: true,
    createdAt: new Date(now - 3 * 24 * 60 * MINUTE).toISOString(),
  },
];

export const NOTIFICATIONS_RESOURCE = 'notifications';

const state: { rows: Notification[] } = {
  rows: SEED.map((row) => ({ ...row })),
};

const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * The notification feed.
 *
 * A module-level store, like the other demo services: reads survive client
 * navigation (not a reload) and writes are lost when the tab closes. Replace it
 * with `createRestCrudService`/a `fetch` against your API — the screen depends
 * on nothing else.
 */
export const notificationsService = {
  async list(): Promise<NotificationFeed> {
    await delay(240);
    const items = sortRows(state.rows, {
      field: 'createdAt',
      order: 'desc',
    });
    return { items, unread: items.filter((item) => !item.read).length };
  },

  /**
   * Marks one, several or every notification as read. `'all'` is the "mark all
   * read" action: it is idempotent, so a double click is harmless.
   */
  async markRead(ids: readonly string[] | 'all'): Promise<void> {
    await delay(220);
    if (ids !== 'all' && ids.length === 0) {
      throw new ApiError({
        code: 'bad-request',
        status: 400,
        message: 'No notification id given',
      });
    }
    const wanted = ids === 'all' ? null : new Set(ids);
    for (const row of state.rows) {
      if (!wanted || wanted.has(row.id)) row.read = true;
    }
  },
};

/**
 * The same change applied to a `NotificationFeed` in the query cache, so the
 * badge and the dots clear the moment the user clicks instead of when the
 * request lands. Exported for the optimistic mutation and unit-tested on its
 * own.
 */
export function markReadLocally(
  feed: NotificationFeed,
  ids: readonly string[] | 'all',
): NotificationFeed {
  const wanted = ids === 'all' ? null : new Set(ids);
  const items = feed.items.map((item) =>
    !wanted || wanted.has(item.id) ? { ...item, read: true } : item,
  );
  if (!wanted) return { items, unread: 0 };
  const cleared = feed.items.filter(
    (item) => !item.read && wanted.has(item.id),
  ).length;
  return { items, unread: Math.max(0, feed.unread - cleared) };
}
