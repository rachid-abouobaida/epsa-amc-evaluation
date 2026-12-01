import type { Metadata } from 'next';
import { requireUser } from '@/features/auth/rbac/require';
import { DashboardContent } from '@/features/dashboard/dashboard-content';

export const metadata: Metadata = {
  title: 'Tableau de bord — EVALIA EPSA',
  description: 'Tableau de bord et gestion des examens EVALIA',
};

export default async function DashboardPage() {
  await requireUser();
  return <DashboardContent />;
}
