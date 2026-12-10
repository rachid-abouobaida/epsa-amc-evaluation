import type { Metadata } from 'next';
import { ExamDetailContent } from '@/features/exams/exam-detail-content';

export const metadata: Metadata = {
  title: 'Résultats & Analyses — EPSA Évaluation',
};

interface SubPageProps {
  params: Promise<{ id: string }>;
}

export default async function ExamResultsPage({ params }: SubPageProps) {
  const { id } = await params;
  return <ExamDetailContent examId={id} initialTab="results" />;
}
