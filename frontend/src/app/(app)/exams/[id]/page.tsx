import type { Metadata } from 'next';
import { ExamDetailContent } from '@/features/exams/exam-detail-content';

export const metadata: Metadata = {
  title: 'Détail de l’examen — EPSA Évaluation',
  description: 'Gestion détaillée, candidats, questions, workflow et résultats',
};

interface ExamDetailPageProps {
  params: Promise<{ id: string }>;
}

export default async function ExamDetailPage({ params }: ExamDetailPageProps) {
  const { id } = await params;
  return <ExamDetailContent examId={id} />;
}
