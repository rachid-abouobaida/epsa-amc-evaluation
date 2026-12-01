'use client';

import { Layout } from 'antd';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import {
  SIDEBAR_COLLAPSED_WIDTH,
  SIDEBAR_WIDTH,
} from '@/features/theme/theme-tokens';
import { BrandMark } from './brand';
import { SidebarNav } from './sidebar-nav';
import { SidebarUserCard } from './sidebar-user-card';

const { Sider } = Layout;

export interface SidebarProps {
  collapsed: boolean;
}

/**
 * Desktop navigation rail: brand block, scrollable navigation and a footer card
 * with the signed-in user. The collapse control lives in the topbar (matching
 * the Next-Starter shell), so the rail itself holds only navigation.
 *
 * The rail is **always dark** — it carries the Next-Starter navy in both app
 * themes and has no light variant. All of its colours come from the `--rail-*`
 * custom properties in `shell.css`.
 *
 * It is always rendered (hidden below `lg` with CSS, where `MobileNav` takes
 * over) so a desktop first paint already includes the rail.
 */
export function Sidebar({ collapsed }: SidebarProps) {
  const t = useTranslations('app');

  return (
    <Sider
      collapsed={collapsed}
      collapsedWidth={SIDEBAR_COLLAPSED_WIDTH}
      width={SIDEBAR_WIDTH}
      trigger={null}
      collapsible
      theme="dark"
      className="app-sider"
      style={{ height: '100dvh' }}
    >
      <div className="app-sider__inner">
        <Link
          href="/dashboard"
          className="app-sider__brand"
          aria-label={t('breadcrumbHome')}
        >
          <BrandMark size={40} solid />
          <div data-brand-name className="ms-2.5 flex flex-col leading-tight">
            <span className="text-[14px] font-bold tracking-tight text-white">
              EPSA Agadir
            </span>
            <span className="text-[10px] font-medium tracking-wide text-emerald-400">
              Sciences Agronomiques
            </span>
          </div>
        </Link>

        <div className="app-sider__scroll">
          <SidebarNav collapsed={collapsed} />
        </div>

        <SidebarUserCard collapsed={collapsed} />
      </div>
    </Sider>
  );
}
