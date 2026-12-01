import type { Metadata } from 'next';
import { ExamsListContent } from '@/features/exams/exams-list-content';

export const metadata: Metadata = {
  title: 'Examens — EVALIA',
  description: 'Gestion et liste des examens EVALIA AMC',
};

export default function ExamsPage() {
  return <ExamsListContent />;
}
