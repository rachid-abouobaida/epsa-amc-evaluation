import type { Metadata } from 'next';
import { ExamDetailContent } from '@/features/exams/exam-detail-content';

export const metadata: Metadata = {
  title: 'Candidats — EPSA Évaluation',
};

interface SubPageProps {
  params: Promise<{ id: string }>;
}

export default async function ExamStudentsPage({ params }: SubPageProps) {
  const { id } = await params;
  return <ExamDetailContent examId={id} initialTab="students" />;
}
