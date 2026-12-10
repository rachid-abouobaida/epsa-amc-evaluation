import type { Metadata } from 'next';
import { ExamsListContent } from '@/features/exams/exams-list-content';

export const metadata: Metadata = {
  title: 'Examens — EPSA Évaluation',
  description: 'Gestion et liste des examens EPSA Évaluation',
};

export default function ExamsPage() {
  return <ExamsListContent />;
}
