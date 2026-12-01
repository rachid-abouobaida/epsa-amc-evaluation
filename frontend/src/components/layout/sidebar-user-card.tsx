'use client';

import { LogoutOutlined, UserOutlined } from '@ant-design/icons';
import { Avatar, Button, Dropdown, Tooltip } from 'antd';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useAuth } from '@/features/auth/hooks/auth-provider';
import { useAccountMenuItems } from './user-menu';

/**
 * Rail footer: the signed-in identity, pinned to a fixed 64px block that
 * mirrors the brand block, so nothing snaps mid-collapse.
 *
 * Collapsed, the identity collapses to its avatar and the account menu moves
 * into a dropdown (logout included) rather than disappearing. antd's `Space`
 * is deliberately not used: it wraps children in a `.ant-space-item` div with
 * `min-width: auto`, which stops the email from ellipsising and pushes the
 * logout button into the rail's `overflow: hidden`, making it unclickable.
 */
export function SidebarUserCard({ collapsed }: { collapsed: boolean }) {
  const router = useRouter();
  const { user, signOut, isSigningOut } = useAuth();
  const t = useTranslations('auth');
  const tRoles = useTranslations('users.role');
  const tApp = useTranslations('app');
  const accountItems = useAccountMenuItems();

  if (!user) return null;

  const avatar = (
    <Avatar
      size={32}
      style={{ backgroundColor: 'var(--rail-accent)', flexShrink: 0 }}
      icon={<UserOutlined />}
    />
  );

  if (collapsed) {
    return (
      <div className="app-sider__footer">
        <Dropdown
          placement="topLeft"
          trigger={['click']}
          menu={{ items: accountItems }}
        >
          <Tooltip title={user.email} placement="right">
            <Button
              type="text"
              className="app-sider__identity"
              aria-label={tApp('accountSettings')}
            >
              {avatar}
            </Button>
          </Tooltip>
        </Dropdown>
      </div>
    );
  }

  return (
    <div className="app-sider__footer">
      <Button
        type="text"
        className="app-sider__identity"
        onClick={() => router.push('/settings/profile')}
      >
        {avatar}
        <span className="app-sider__identity-text">
          <span className="app-sider__identity-name">
            {user.name ?? user.email}
          </span>
          <span className="app-sider__identity-role">{tRoles(user.role)}</span>
        </span>
      </Button>
      <Tooltip title={t('signOut')}>
        <Button
          type="text"
          shape="circle"
          className="app-sider__logout"
          aria-label={t('signOut')}
          loading={isSigningOut}
          icon={<LogoutOutlined />}
          onClick={() => signOut()}
        />
      </Tooltip>
    </div>
  );
}
