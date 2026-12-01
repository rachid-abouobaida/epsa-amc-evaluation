'use client';

import { DesktopOutlined, MoonOutlined, SunOutlined } from '@ant-design/icons';
import { Button, Dropdown, Tooltip } from 'antd';
import type { ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { useTheme } from '@/features/theme/use-theme';
import type { ThemePreference } from '@/features/theme/theme-state';

/**
 * Theme toggle: an icon button that opens a menu with light / dark / system, so
 * the OS-linked mode stays reachable even after picking an explicit theme.
 */
export function ThemeToggle() {
  const t = useTranslations('theme');
  const { theme, mode, setTheme } = useTheme();

  const icon =
    theme === 'system' ? (
      <DesktopOutlined />
    ) : mode === 'dark' ? (
      <MoonOutlined />
    ) : (
      <SunOutlined />
    );

  const options: { key: ThemePreference; label: string; icon: ReactNode }[] = [
    { key: 'light', label: t('light'), icon: <SunOutlined /> },
    { key: 'dark', label: t('dark'), icon: <MoonOutlined /> },
    { key: 'system', label: t('system'), icon: <DesktopOutlined /> },
  ];

  return (
    <Dropdown
      trigger={['click']}
      placement="bottomRight"
      menu={{
        selectable: true,
        selectedKeys: [theme],
        items: options.map((option) => ({
          key: option.key,
          label: option.label,
          icon: option.icon,
          onClick: () => setTheme(option.key),
        })),
      }}
    >
      <Tooltip title={t('appearance')}>
        <Button
          type="text"
          aria-label={t('appearance')}
          icon={icon}
          className="!text-base"
        />
      </Tooltip>
    </Dropdown>
  );
}
