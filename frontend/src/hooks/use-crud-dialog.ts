'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useTableState } from './use-table-state';

export type CrudDialogMode = 'create' | 'edit' | 'view';

export interface CrudDialog<T> {
  mode: CrudDialogMode;
  /** The record being shown or edited; `null` while creating. */
  record: T | null;
}

export interface UseCrudDialogOptions<T> {
  /**
   * Query-string key carrying a record id (`'user'` → `?user=usr_001`). When
   * set, opening such a link opens the dialog for that record.
   */
  parameter?: string;
  /**
   * Loads a deep-linked record the table has not loaded (another page, another
   * filter). Pass a stable reference — memoise it with `useCallback`.
   */
  fetchRecord?: (id: string) => Promise<T>;
}

export interface UseCrudDialogResult<T> {
  /** `null` when nothing is open. */
  dialog: CrudDialog<T> | null;
  openCreate: () => void;
  openView: (record: T) => void;
  openEdit: (record: T) => void;
  close: () => void;
}

/**
 * Owns the "one record at a time" dialog of a CRUD screen.
 *
 *   const { dialog, openEdit, openView, openCreate, close } = useCrudDialog({
 *     parameter: 'user',
 *     fetchRecord: useCallback((id) => usersService.get(id), []),
 *   });
 *
 * Opening and closing are plain state, so the dialog reacts on the same render
 * as the click. The URL is read, never written, for row actions: `?user=<id>`
 * on load (or on a link) opens that record read-only — a shared link always
 * shows a record instead of failing on a permission the sender happens to have.
 * Closing a deep-linked dialog drops the parameter with `replace`, so a refresh
 * does not reopen it.
 */
export function useCrudDialog<T>({
  parameter,
  fetchRecord,
}: UseCrudDialogOptions<T> = {}): UseCrudDialogResult<T> {
  const { extras, setExtra } = useTableState({
    extraKeys: parameter ? [parameter] : [],
  });
  const [dialog, setDialog] = useState<CrudDialog<T> | null>(null);

  const deepLinkId = parameter ? extras[parameter] : undefined;
  // Ids already looked up, so a re-render (or a rejected id) never re-fetches.
  const resolved = useRef(new Set<string>());

  useEffect(() => {
    if (!parameter || !deepLinkId || !fetchRecord || dialog) return;
    if (resolved.current.has(deepLinkId)) return;
    resolved.current.add(deepLinkId);

    // Deliberately not guarded by a "still mounted" flag: Strict Mode runs the
    // effect twice, and the second run returns early on the line above — so a
    // cancellation flag would kill the only fetch that was ever started.
    void fetchRecord(deepLinkId).then(
      (record) => setDialog({ mode: 'view', record }),
      () => {
        // Unknown (or forbidden) id: the link is broken, so drop it rather than
        // leaving a parameter that does nothing.
        setExtra(parameter, null, 'replace');
      },
    );
  }, [parameter, deepLinkId, fetchRecord, dialog, setExtra]);

  const openCreate = useCallback(
    () => setDialog({ mode: 'create', record: null }),
    [],
  );
  const openView = useCallback(
    (record: T) => setDialog({ mode: 'view', record }),
    [],
  );
  const openEdit = useCallback(
    (record: T) => setDialog({ mode: 'edit', record }),
    [],
  );

  const close = useCallback(() => {
    setDialog(null);
    if (parameter && extras[parameter] !== undefined) {
      setExtra(parameter, null, 'replace');
    }
  }, [parameter, extras, setExtra]);

  return { dialog, openCreate, openView, openEdit, close };
}
