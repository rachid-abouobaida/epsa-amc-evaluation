'use client';

import { GlobalOutlined } from '@ant-design/icons';
import { Button, Dropdown, Tooltip } from 'antd';
import { useLocale, useTranslations } from 'next-intl';
import { useTransition } from 'react';
import { setLocaleAction } from '@/features/i18n/locale-actions';
import { localeOptions, type Locale } from '@/features/site/config';

/**
 * Language menu: a globe trigger opening the list of supported locales, with
 * the active one ticked. The choice is persisted through a server action (a
 * cookie), so the whole tree re-renders in the new locale — including
 * `dir="rtl"` for Arabic and antd's own direction.
 */
export function LanguageMenu() {
  const t = useTranslations('app');
  const activeLocale = useLocale() as Locale;
  const [isPending, startTransition] = useTransition();

  const items = localeOptions.map((option) => ({
    key: option.value,
    label: option.label,
    onClick: () => {
      if (option.value === activeLocale) return;
      startTransition(async () => {
        await setLocaleAction(option.value);
      });
    },
  }));

  return (
    <Dropdown
      trigger={['click']}
      placement="bottomRight"
      disabled={isPending}
      menu={{ items, selectedKeys: [activeLocale] }}
    >
      <Tooltip title={t('language')}>
        <Button
          type="text"
          aria-label={t('language')}
          icon={<GlobalOutlined />}
          className="!text-base"
        />
      </Tooltip>
    </Dropdown>
  );
}
