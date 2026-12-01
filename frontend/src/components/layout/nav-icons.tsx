'use client';

import {
  AppstoreOutlined,
  AuditOutlined,
  BgColorsOutlined,
  BookOutlined,
  CalendarOutlined,
  DashboardOutlined,
  EditOutlined,
  FileTextOutlined,
  FilterOutlined,
  LockOutlined,
  PlusCircleOutlined,
  SafetyCertificateOutlined,
  ScanOutlined,
  SettingOutlined,
  SolutionOutlined,
  TeamOutlined,
  TrophyOutlined,
  UserOutlined,
  WarningOutlined,
} from '@ant-design/icons';
import type { CSSProperties, ReactNode } from 'react';
import type { NavIconKey } from '@/features/navigation/nav-config';

/**
 * Icon set for navigation.
 */
const NAV_ICONS: Record<NavIconKey, ReactNode> = {
  dashboard: <DashboardOutlined />,
  exams: <FileTextOutlined />,
  newExam: <PlusCircleOutlined />,
  scanner: <ScanOutlined />,
  settings: <SettingOutlined />,
  profile: <UserOutlined />,
  appearance: <BgColorsOutlined />,
  security: <LockOutlined />,
  organization: <BookOutlined />,
  documentation: <BookOutlined />,
};

export function navIcon(key: NavIconKey | undefined): ReactNode {
  return key ? NAV_ICONS[key] : undefined;
}

const SECTION_ACCENTS: Record<string, string> = {
  evaluation: '#15803d',
  account: '#0284c7',
};

export function sectionAccent(sectionId: string): string | undefined {
  return SECTION_ACCENTS[sectionId];
}

export function sectionIcon(
  key: NavIconKey | undefined,
  accent: string | undefined,
): ReactNode {
  const icon = navIcon(key);
  if (!icon || !accent) return icon;
  return (
    <span
      className="text-[15px]"
      style={{ '--nav-accent': accent } as CSSProperties}
    >
      {icon}
    </span>
  );
}
