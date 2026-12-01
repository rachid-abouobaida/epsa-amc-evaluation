'use client';

import {
  BgColorsOutlined,
  BookOutlined,
  SearchOutlined,
  TranslationOutlined,
} from '@ant-design/icons';
import { Input, Modal } from 'antd';
import type { InputRef } from 'antd';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useTransition,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { useAuth } from '@/features/auth/hooks/auth-provider';
import { setLocaleAction } from '@/features/i18n/locale-actions';
import {
  NAV_SECTIONS,
  filterNavSections,
  type NavIconKey,
} from '@/features/navigation/nav-config';
import { localeOptions, siteConfig } from '@/features/site/config';
import { useTheme } from '@/features/theme/use-theme';
import { matchesSearch } from '@/libs/utils';
import { navIcon } from '../layout/nav-icons';

type Translate = (
  key: string,
  values?: Record<string, string | number>,
) => string;

interface PageCommand {
  kind: 'page';
  key: string;
  label: string;
  group: string;
  href: string;
  icon?: NavIconKey;
}

interface ActionCommand {
  kind: 'action';
  key: string;
  label: string;
  group: string;
  icon: ReactNode;
  run: () => void | Promise<void>;
}

type Command = PageCommand | ActionCommand;

export interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
}

/**
 * Ctrl/Cmd+K command palette.
 *
 * Pages come from `nav-config.ts` (already filtered by permission), so adding a
 * nav entry makes it searchable with nothing else to register. Actions cover
 * the cross-cutting controls: theme, language and documentation.
 */
export function CommandPalette({ open, onClose }: CommandPaletteProps) {
  const t = useTranslations('command');
  const tNav = useTranslations('nav');
  const tTheme = useTranslations('theme');
  const router = useRouter();
  const { hasPermission } = useAuth();
  const { isDark, toggleTheme } = useTheme();
  const [, startTransition] = useTransition();

  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<InputRef>(null);

  const tAs = t as Translate;
  const tNavAs = tNav as Translate;

  const commands = useMemo<Command[]>(() => {
    const sections = filterNavSections(NAV_SECTIONS, hasPermission);

    const pages: PageCommand[] = sections.flatMap((section) => {
      const group = tNavAs(section.labelKey);
      return section.items.flatMap((item) => {
        if (item.children?.length) {
          return item.children.map((child) => ({
            kind: 'page' as const,
            key: child.href,
            label: tNavAs(child.labelKey),
            group,
            href: child.href,
            icon: child.icon,
          }));
        }
        return [
          {
            kind: 'page' as const,
            key: item.href,
            label: tNavAs(item.labelKey),
            group,
            href: item.href,
            icon: item.icon,
          },
        ];
      });
    });

    const actions: ActionCommand[] = [
      {
        kind: 'action',
        key: 'theme',
        label: tAs('switchTheme', {
          theme: isDark ? tTheme('light') : tTheme('dark'),
        }),
        group: tAs('actions'),
        icon: <BgColorsOutlined />,
        run: toggleTheme,
      },
      ...localeOptions.map<ActionCommand>((option) => ({
        kind: 'action',
        key: `locale:${option.value}`,
        label: tAs('switchLocale', { locale: option.label }),
        group: tAs('actions'),
        icon: <TranslationOutlined />,
        run: () =>
          new Promise<void>((resolve) => {
            startTransition(async () => {
              await setLocaleAction(option.value);
              resolve();
            });
          }),
      })),
      {
        kind: 'action',
        key: 'docs',
        label: tAs('openDocs'),
        group: tAs('actions'),
        icon: <BookOutlined />,
        run: () =>
          window.open(
            siteConfig.links.documentation,
            '_blank',
            'noopener,noreferrer',
          ),
      },
    ];

    return [...pages, ...actions];
  }, [hasPermission, isDark, toggleTheme, tAs, tNavAs, tTheme]);

  const results = useMemo(() => {
    const term = query.trim();
    if (!term) return commands;
    return commands.filter((command) =>
      matchesSearch([command.label, command.group], term),
    );
  }, [commands, query]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query, open]);

  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open]);

  useEffect(() => {
    document
      .getElementById(`palette-item-${activeIndex}`)
      ?.scrollIntoView({ block: 'nearest' });
  }, [activeIndex]);

  const close = useCallback(() => {
    setQuery('');
    setActiveIndex(0);
    onClose();
  }, [onClose]);

  const run = useCallback(
    (command: Command) => {
      close();
      if (command.kind === 'action') {
        void command.run();
        return;
      }
      router.push(command.href);
    },
    [close, router],
  );

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActiveIndex((index) => Math.min(index + 1, results.length - 1));
      return;
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActiveIndex((index) => Math.max(index - 1, 0));
      return;
    }
    if (event.key === 'Home') {
      event.preventDefault();
      setActiveIndex(0);
      return;
    }
    if (event.key === 'End') {
      event.preventDefault();
      setActiveIndex(Math.max(results.length - 1, 0));
      return;
    }
    if (event.key === 'Enter') {
      event.preventDefault();
      const selected = results[activeIndex];
      if (selected) run(selected);
    }
  };

  return (
    <Modal
      open={open}
      onCancel={close}
      footer={null}
      closable={false}
      width={560}
      style={{ top: 88 }}
      styles={{ body: { padding: 0 } }}
      aria-label={t('title')}
    >
      <Input
        ref={inputRef}
        size="large"
        variant="borderless"
        prefix={<SearchOutlined className="text-black/35 dark:text-white/35" />}
        placeholder={t('placeholder')}
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        onKeyDown={onKeyDown}
        role="combobox"
        aria-expanded
        aria-controls="command-palette-list"
        aria-activedescendant={
          results[activeIndex] ? `palette-item-${activeIndex}` : undefined
        }
      />

      <div
        id="command-palette-list"
        role="listbox"
        aria-label={t('title')}
        className="max-h-[360px] overflow-y-auto border-t border-black/6 p-2 dark:border-white/8"
      >
        {results.length === 0 ? (
          <p className="px-3 py-6 text-center text-sm text-black/45 dark:text-white/45">
            {t('noResults')}
          </p>
        ) : (
          results.map((command, index) => {
            const isActive = index === activeIndex;
            return (
              <button
                key={command.key}
                id={`palette-item-${index}`}
                type="button"
                role="option"
                aria-selected={isActive}
                onMouseEnter={() => setActiveIndex(index)}
                onClick={() => run(command)}
                className={`flex w-full items-center gap-3 rounded-lg px-3 py-2 text-start text-sm transition-colors ${
                  isActive ? 'bg-[var(--accent-soft)]' : ''
                }`}
              >
                <span className="flex size-5 shrink-0 items-center justify-center text-[var(--accent)]">
                  {command.kind === 'page'
                    ? navIcon(command.icon)
                    : command.icon}
                </span>
                <span className="min-w-0 flex-1 truncate">{command.label}</span>
                <span className="shrink-0 text-[11px] text-black/40 dark:text-white/40">
                  {command.group}
                </span>
              </button>
            );
          })
        )}
      </div>

      <div className="border-t border-black/6 px-4 py-2 text-[11px] text-black/40 dark:border-white/8 dark:text-white/40">
        {t('hint')}
      </div>
    </Modal>
  );
}
