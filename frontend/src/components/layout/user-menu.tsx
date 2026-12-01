'use client';

import {
  ApartmentOutlined,
  LockOutlined,
  LogoutOutlined,
  SettingOutlined,
  UserOutlined,
} from '@ant-design/icons';
import { Dropdown, Tag, type MenuProps } from 'antd';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useAuth } from '@/features/auth/hooks/auth-provider';
import { getPermissionsForRole } from '@/features/auth/rbac/roles';

/**
 * Role badge for the signed-in user. Shows the role plus how many permissions
 * it grants — a small but useful signal while building a role-aware screen.
 */
export function UserRoleTag() {
  const tRoles = useTranslations('users.role');
  const { user } = useAuth();
  if (!user) return null;

  const permissionCount = getPermissionsForRole(user.role).length;

  return (
    <Tag variant="filled" className="!m-0 !border-0">
      {tRoles(user.role)}
      <span className="ms-1 text-[11px] opacity-70">{permissionCount}</span>
    </Tag>
  );
}

/** Compact session summary used in the user menu header. */
export function UserMenuHeader() {
  const { user } = useAuth();
  const t = useTranslations('auth');
  const tRoles = useTranslations('users.role');
  if (!user) return null;

  return (
    <div className="w-60 px-3 py-2">
      <p className="truncate text-sm font-semibold">
        {user.name ?? user.email}
      </p>
      <p className="truncate text-xs text-black/55 dark:text-white/55">
        {user.email}
      </p>
      <div className="mt-2 flex items-center gap-2">
        <Tag variant="filled" className="!m-0 !border-0 !text-xs">
          <ApartmentOutlined className="me-1" />
          {tRoles(user.role)}
        </Tag>
        <span className="text-[11px] text-black/45 dark:text-white/45">
          {user.authMethod === 'oidc' ? t('signedInAs') : t('demoTitle')}
        </span>
      </div>
    </div>
  );
}

/**
 * Account menu shared by the topbar avatar and the rail's user card: profile,
 * appearance settings, the lock-screen latch, and sign-out.
 */
export function useAccountMenuItems(): MenuProps['items'] {
  const router = useRouter();
  const t = useTranslations('auth');
  const tApp = useTranslations('app');
  const { user, signOut, isSigningOut, lock } = useAuth();

  if (!user) return [];

  const lockScreen = () => {
    lock();
    router.push('/lock');
  };

  return [
    { key: 'identity', type: 'group', label: <UserMenuHeader /> },
    { type: 'divider' },
    {
      key: 'profile',
      icon: <UserOutlined />,
      label: tApp('viewProfile'),
      onClick: () => router.push('/settings/profile'),
    },
    {
      key: 'settings',
      icon: <SettingOutlined />,
      label: tApp('accountSettings'),
      onClick: () => router.push('/settings/appearance'),
    },
    {
      key: 'lock',
      icon: <LockOutlined />,
      label: t('lockScreen'),
      onClick: lockScreen,
    },
    { type: 'divider' },
    {
      key: 'signout',
      icon: <LogoutOutlined />,
      danger: true,
      label: isSigningOut ? t('signingOut') : t('signOut'),
      onClick: () => signOut(),
    },
  ];
}

export interface UserMenuProps {
  trigger: React.ReactNode;
}

/** Avatar dropdown: identity, profile, lock screen and sign-out. */
export function UserMenu({ trigger }: UserMenuProps) {
  const items = useAccountMenuItems();

  return (
    <Dropdown trigger={['click']} placement="bottomRight" menu={{ items }}>
      {trigger}
    </Dropdown>
  );
}
