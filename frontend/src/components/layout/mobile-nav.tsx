'use client';

import { Drawer } from 'antd';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { siteConfig } from '@/features/site/config';
import { useIsRtl } from '@/features/i18n/use-locale';
import { BrandMark } from './brand';
import { SidebarNav } from './sidebar-nav';
import { SidebarUserCard } from './sidebar-user-card';

export interface MobileNavProps {
  open: boolean;
  onClose: () => void;
}

/**
 * Off-canvas navigation for small screens. Reuses `SidebarNav` and the user
 * card, so the same permission filtering, active-route logic and rail palette
 * apply — one source of truth for both navigation surfaces.
 */
export function MobileNav({ open, onClose }: MobileNavProps) {
  const t = useTranslations('app');
  const isRtl = useIsRtl();

  return (
    <Drawer
      open={open}
      onClose={onClose}
      placement={isRtl ? 'right' : 'left'}
      size={280}
      rootClassName="app-drawer"
      closable
      styles={{ body: { padding: 0 } }}
      aria-label={t('openMenu')}
    >
      <div className="app-sider__inner">
        <Link href="/dashboard" className="app-sider__brand" onClick={onClose}>
          <BrandMark size={28} />
          <span data-brand-name>{siteConfig.organization.logoText}</span>
        </Link>
        <div className="app-sider__scroll">
          <SidebarNav onNavigate={onClose} />
        </div>
        <SidebarUserCard collapsed={false} />
      </div>
    </Drawer>
  );
}
