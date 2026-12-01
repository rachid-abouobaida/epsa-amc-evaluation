'use client';

import { App } from 'antd';
import { useCallback } from 'react';

export interface ConfirmDialogOptions {
  title: string;
  description?: string;
  okText?: string;
  cancelText?: string;
  /** Renders the confirm button in the destructive style. */
  danger?: boolean;
}

export type ConfirmDialogFn = (
  options: ConfirmDialogOptions,
) => Promise<boolean>;

/**
 * Promise-based confirmation dialog built on antd's `App` context (so it
 * inherits the active theme, locale and RTL direction, unlike `Modal.confirm`).
 *
 *   const confirm = useConfirm();
 *   if (await confirm({ title: t('users.deleteTitle'), danger: true })) {
 *     await remove(id);
 *   }
 *
 * Resolves `false` when dismissed with Escape, the mask, or the cancel button.
 */
export function useConfirm(): ConfirmDialogFn {
  const { modal } = App.useApp();

  return useCallback<ConfirmDialogFn>(
    (options) =>
      new Promise<boolean>((resolve) => {
        modal.confirm({
          title: options.title,
          content: options.description,
          okText: options.okText,
          cancelText: options.cancelText,
          okButtonProps: options.danger
            ? { color: 'danger', variant: 'solid' }
            : { color: 'primary', variant: 'solid' },
          centered: true,
          onOk: () => resolve(true),
          onCancel: () => resolve(false),
        });
      }),
    [modal],
  );
}
