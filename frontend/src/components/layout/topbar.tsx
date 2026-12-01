'use client';

import {
  MenuFoldOutlined,
  MenuOutlined,
  MenuUnfoldOutlined,
  SearchOutlined,
} from '@ant-design/icons';
import { Avatar, Button, Tooltip } from 'antd';
import { useTranslations } from 'next-intl';
import { useAuth } from '@/features/auth/hooks/auth-provider';
import { initialsOf } from '@/libs/utils';
import { ThemeToggle } from '@/components/shared/theme-toggle';
import { FullscreenToggle } from './fullscreen-toggle';
import { LanguageMenu } from './language-menu';
import { NotificationsMenu } from './notifications-menu';
import { UserMenu } from './user-menu';

export interface TopbarProps {
  collapsed: boolean;
  onToggleCollapsed: () => void;
  onOpenMobileNav: () => void;
  onOpenSearch: () => void;
}

/**
 * Application header: navigation trigger, command-palette entry point, and the
 * personal controls (language, theme, notifications, account).
 *
 * Two trigger buttons are rendered and one is hidden with CSS rather than with
 * a JS breakpoint, so the server and the first client render always agree.
 */
export function Topbar({
  collapsed,
  onToggleCollapsed,
  onOpenMobileNav,
  onOpenSearch,
}: TopbarProps) {
  const t = useTranslations('app');
  const { user } = useAuth();

  return (
    <header className="sticky top-0 z-30 flex h-16 w-full shrink-0 items-center gap-1.5 border-b border-black/6 bg-[var(--surface)]/90 px-2.5 backdrop-blur-md sm:px-4 lg:px-6 dark:border-white/8">
      <Button
        type="text"
        className="!inline-flex lg:!hidden"
        aria-label={t('openMenu')}
        icon={<MenuOutlined />}
        onClick={onOpenMobileNav}
      />

      <Tooltip title={collapsed ? t('expandSidebar') : t('collapseSidebar')}>
        <Button
          type="text"
          className="!hidden lg:!inline-flex"
          aria-label={collapsed ? t('expandSidebar') : t('collapseSidebar')}
          icon={collapsed ? <MenuUnfoldOutlined /> : <MenuFoldOutlined />}
          onClick={onToggleCollapsed}
        />
      </Tooltip>

      <button
        type="button"
        onClick={onOpenSearch}
        className="ms-1 hidden h-9 w-64 xl:w-96 items-center gap-2 rounded-lg border border-black/8 bg-black/2 px-3 text-sm text-black/45 transition-colors hover:border-black/15 hover:bg-black/4 md:flex dark:border-white/10 dark:bg-white/4 dark:text-white/45 dark:hover:border-white/20 dark:hover:bg-white/6"
        aria-label={t('searchPlaceholder')}
      >
        <SearchOutlined />
        <span className="min-w-0 flex-1 truncate text-start">
          {t('searchPlaceholder')}
        </span>
        <kbd className="rounded border border-black/10 bg-[var(--surface)] px-1.5 py-0.5 text-[10px] font-medium dark:border-white/15">
          ⌘K
        </kbd>
      </button>

      <Button
        type="text"
        className="md:!hidden"
        aria-label={t('searchPlaceholder')}
        icon={<SearchOutlined />}
        onClick={onOpenSearch}
      />

      <div className="flex-1" />

      <FullscreenToggle />
      <LanguageMenu />
      <ThemeToggle />
      <NotificationsMenu />

      <UserMenu
        trigger={
          <button
            type="button"
            className="ms-1 flex items-center gap-2 rounded-full border border-black/8 py-1 ps-1 pe-2.5 transition-colors hover:border-black/16 hover:bg-black/3 dark:border-white/10 dark:hover:border-white/20 dark:hover:bg-white/5"
            aria-label={t('accountSettings')}
          >
            <Avatar size={30} className="!bg-[var(--accent)] !text-xs">
              {initialsOf(user?.name ?? user?.email ?? '')}
            </Avatar>
            <span className="hidden max-w-44 truncate text-xs font-medium xl:inline">
              {user?.name ?? user?.email}
            </span>
          </button>
        }
      />
    </header>
  );
}
