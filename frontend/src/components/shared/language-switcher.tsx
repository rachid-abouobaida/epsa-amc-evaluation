'use client';

import { Button, Tooltip } from 'antd';
import { CheckOutlined, TranslationOutlined } from '@ant-design/icons';
import { useTransition } from 'react';
import { useLocale } from 'next-intl';
import { useIsRtl } from '@/features/i18n/use-locale';
import { setLocaleAction } from '@/features/i18n/locale-actions';
import { localeOptions, type Locale } from '@/features/site/config';
import { cn } from '@/libs/utils';

export interface LanguageSwitcherProps {
  /** `menu` renders compact flags in a row; `list` renders full-width rows. */
  variant?: 'menu' | 'list';
}

/**
 * Language switcher backed by a server action, so the choice is persisted in a
 * cookie and the whole tree re-renders in the new locale — including
 * `dir="rtl"` for Arabic and antd's own direction.
 */
export function LanguageSwitcher({ variant = 'menu' }: LanguageSwitcherProps) {
  const activeLocale = useLocale() as Locale;
  const isRtl = useIsRtl();
  const [isPending, startTransition] = useTransition();

  const select = (locale: Locale) => {
    if (locale === activeLocale) return;
    startTransition(async () => {
      await setLocaleAction(locale);
    });
  };

  if (variant === 'list') {
    return (
      <div className="flex flex-col gap-1" dir={isRtl ? 'rtl' : 'ltr'}>
        {localeOptions.map((option) => (
          <button
            key={option.value}
            type="button"
            disabled={isPending}
            onClick={() => select(option.value)}
            className={cn(
              'flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2 text-start text-sm transition-colors',
              'hover:bg-black/5 disabled:opacity-60 dark:hover:bg-white/8',
              option.value === activeLocale &&
                'bg-[var(--accent-soft)] font-medium text-[var(--accent)]',
            )}
          >
            <span className="flex items-center gap-2">
              <span aria-hidden>{option.flag}</span>
              <span>{option.label}</span>
              <span className="text-xs text-black/40 dark:text-white/40">
                {option.name}
              </span>
            </span>
            {option.value === activeLocale ? <CheckOutlined /> : null}
          </button>
        ))}
      </div>
    );
  }

  return (
    <div className="flex items-center gap-1">
      {localeOptions.map((option) => {
        const isActive = option.value === activeLocale;
        return (
          <Tooltip key={option.value} title={option.name}>
            <Button
              type="text"
              size="small"
              aria-label={option.name}
              aria-pressed={isActive}
              disabled={isPending}
              onClick={() => select(option.value)}
              className={cn(
                '!px-2',
                isActive && '!bg-[var(--accent-soft)] font-semibold',
              )}
            >
              <span aria-hidden className="text-base leading-none">
                {option.flag}
              </span>
              <span className="sr-only">{option.name}</span>
            </Button>
          </Tooltip>
        );
      })}
    </div>
  );
}

/** Icon-only trigger used inside the command palette. */
export function LanguageSwitcherIcon() {
  return <TranslationOutlined aria-hidden />;
}
