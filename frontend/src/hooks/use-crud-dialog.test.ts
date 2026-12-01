import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useCrudDialog } from './use-crud-dialog';

/**
 * `useSearchParams` is the router here, so it is replaced with the value the
 * test wants to be "in the address bar". The hook writes through
 * `window.history`, which jsdom implements for real — so the tests seed both
 * and can assert on the URL the user would actually see.
 */
const location = vi.hoisted(() => ({ search: '' }));

vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(location.search),
}));

interface Row {
  id: string;
  firstName: string;
}

const ROW: Row = { id: 'usr_001', firstName: 'Ada' };

function setUrl(search: string) {
  location.search = search;
  window.history.replaceState(null, '', `/users${search ? `?${search}` : ''}`);
}

beforeEach(() => setUrl(''));

describe('useCrudDialog', () => {
  it('opens create, view and edit from row actions', () => {
    const { result } = renderHook(() => useCrudDialog<Row>());
    expect(result.current.dialog).toBeNull();

    act(() => result.current.openCreate());
    expect(result.current.dialog).toEqual({ mode: 'create', record: null });

    act(() => result.current.openView(ROW));
    expect(result.current.dialog).toEqual({ mode: 'view', record: ROW });

    act(() => result.current.openEdit(ROW));
    expect(result.current.dialog).toEqual({ mode: 'edit', record: ROW });

    act(() => result.current.close());
    expect(result.current.dialog).toBeNull();
  });

  it('opens the record named by the URL, read-only', async () => {
    setUrl('user=usr_001');
    const fetchRecord = vi.fn().mockResolvedValue(ROW);

    const { result } = renderHook(() =>
      useCrudDialog<Row>({ parameter: 'user', fetchRecord }),
    );

    await waitFor(() =>
      expect(result.current.dialog).toEqual({ mode: 'view', record: ROW }),
    );
    expect(fetchRecord).toHaveBeenCalledExactlyOnceWith('usr_001');
    // The link is still shareable: opening it did not rewrite the URL.
    expect(window.location.search).toBe('?user=usr_001');
  });

  it('drops a deep link it cannot resolve and never retries it', async () => {
    setUrl('user=usr_404');
    const fetchRecord = vi.fn().mockRejectedValue(new Error('not found'));

    const { result } = renderHook(() =>
      useCrudDialog<Row>({ parameter: 'user', fetchRecord }),
    );

    await waitFor(() => expect(window.location.search).toBe(''));
    expect(result.current.dialog).toBeNull();
    expect(fetchRecord).toHaveBeenCalledTimes(1);
  });

  it('clears the URL when a deep-linked dialog is closed', async () => {
    setUrl('user=usr_001');
    const fetchRecord = vi.fn().mockResolvedValue(ROW);

    const { result } = renderHook(() =>
      useCrudDialog<Row>({ parameter: 'user', fetchRecord }),
    );
    await waitFor(() => expect(result.current.dialog).not.toBeNull());

    act(() => result.current.close());

    expect(result.current.dialog).toBeNull();
    // Closing *replaces* the entry, so a reload does not reopen the dialog and
    // the back button does not walk into it again.
    expect(window.location.search).toBe('');
  });
});
