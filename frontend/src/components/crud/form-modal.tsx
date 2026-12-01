'use client';

import type { ISchema } from '@formily/json-schema';
import { Button, Modal, Space } from 'antd';
import { useTranslations } from 'next-intl';
import type { RefObject } from 'react';
import {
  SchemaForm,
  type SchemaFormApi,
} from '@/components/formily/schema-form';
import { useConfirm } from '@/components/shared/use-confirm';
import type { CrudDialogMode } from '@/hooks/use-crud-dialog';

export interface FormModalProps {
  open: boolean;
  /** `view` renders the form read-only with a single Close button. */
  mode: CrudDialogMode;
  title: string;
  schema: ISchema;
  initialValues: Record<string, unknown>;
  /**
   * Identity of the record on screen. Changing it rebuilds the form, so moving
   * from one record to the next never leaks the previous values — or its
   * "unsaved changes" state.
   */
  recordKey: string;
  apiRef: RefObject<SchemaFormApi | null>;
  onSubmit: (values: Record<string, unknown>) => void;
  /** Called once the work is done *and* any discard confirmation was accepted. */
  onClose: () => void;
  saving?: boolean;
  /** Dialog width from the `md` breakpoint up; full-width below it. @default 720 */
  width?: number;
}

/**
 * The schema-driven dialog every CRUD screen needs: a `SchemaForm` in a modal,
 * with the three behaviours that are easy to get subtly wrong.
 *
 * - **Unsaved changes.** Closing (the X, the mask, Escape or Cancel) asks for
 *   confirmation when the form is dirty. Only the form's own values count, so
 *   opening a record and closing it never nags.
 * - **Mobile.** Below the `md` breakpoint the dialog fills the width and is
 *   anchored to the top, and the body scrolls internally — a long form keeps
 *   its footer in reach instead of pushing it below the fold.
 * - **Server errors.** The footer submits through the imperative API, so a
 *   rejected save lands under the offending inputs (`applyServerErrors`); the
 *   form is never remounted by a failed request.
 *
 * The chrome is read from the shared `common` namespace rather than taken as
 * five label props: it is identical on every screen.
 */
export function FormModal({
  open,
  mode,
  title,
  schema,
  initialValues,
  recordKey,
  apiRef,
  onSubmit,
  onClose,
  saving,
  width = 720,
}: FormModalProps) {
  const t = useTranslations('common');
  const confirm = useConfirm();
  const readOnly = mode === 'view';

  const handleClose = async () => {
    // Losing a half-typed form is the kind of mistake a user only notices
    // afterwards, so ask first — but only when something was actually entered.
    if (!readOnly && apiRef.current?.isDirty()) {
      const discard = await confirm({
        title: t('discardTitle'),
        description: t('discardDescription'),
        okText: t('discard'),
        cancelText: t('cancel'),
        danger: true,
      });
      if (!discard) return;
    }
    onClose();
  };

  return (
    <Modal
      open={open}
      title={title}
      onCancel={() => void handleClose()}
      width={{ xs: '100vw', md: width }}
      style={{ top: 0, maxWidth: '100vw' }}
      styles={{
        body: { maxHeight: 'calc(100dvh - 220px)', overflowY: 'auto' },
      }}
      destroyOnHidden
      footer={
        readOnly ? (
          <Button onClick={() => void handleClose()}>{t('close')}</Button>
        ) : (
          <Space orientation="horizontal">
            <Button onClick={() => void handleClose()}>{t('cancel')}</Button>
            <Button
              color="primary"
              variant="solid"
              loading={saving}
              onClick={() => apiRef.current?.submit()}
            >
              {saving ? t('saving') : t('save')}
            </Button>
          </Space>
        )
      }
    >
      <SchemaForm
        key={recordKey}
        apiRef={apiRef}
        schema={schema}
        initialValues={initialValues}
        onSubmit={onSubmit}
        disabled={readOnly}
      />
    </Modal>
  );
}
