import type { Metadata } from 'next';
import { requireUser } from '@/features/auth/rbac/require';
import { DashboardContent } from '@/features/dashboard/dashboard-content';

export const metadata: Metadata = {
  title: 'Tableau de bord — EPSA Évaluation',
  description: 'Tableau de bord et gestion des examens EPSA Évaluation',
};

export default async function DashboardPage() {
  await requireUser();
  return <DashboardContent />;
}
