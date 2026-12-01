import { describe, expect, it } from 'vitest';
import { markReadLocally, type NotificationFeed } from './service';

function feed(): NotificationFeed {
  return {
    items: [
      {
        id: 'a',
        kind: 'invite',
        read: false,
        createdAt: '2026-01-01T00:00:00Z',
      },
      { id: 'b', kind: 'sso', read: true, createdAt: '2026-01-02T00:00:00Z' },
      {
        id: 'c',
        kind: 'deploy',
        read: false,
        createdAt: '2026-01-03T00:00:00Z',
      },
    ],
    unread: 2,
  };
}

/**
 * `markReadLocally` is what makes marking a notification read feel instant: the
 * mutation patches the cached feed before the request leaves, so the badge and
 * the dots update on the same click.
 */
describe('markReadLocally', () => {
  it('clears one notification and decrements the badge', () => {
    const patched = markReadLocally(feed(), ['c']);

    expect(patched.items.map((item) => item.read)).toEqual([false, true, true]);
    expect(patched.unread).toBe(1);
  });

  it('clears every notification for the "all" action', () => {
    const patched = markReadLocally(feed(), 'all');

    expect(patched.items.every((item) => item.read)).toBe(true);
    expect(patched.unread).toBe(0);
  });

  it('never reports a negative count, even for an id already read', () => {
    const patched = markReadLocally(feed(), ['b']);

    expect(patched.unread).toBe(2);
    expect(patched.items).toHaveLength(3);
  });

  it('leaves the cached feed untouched', () => {
    const original = feed();
    markReadLocally(original, 'all');

    expect(original.items[0]?.read).toBe(false);
    expect(original.unread).toBe(2);
  });
});
