import type { Metadata } from 'next';
import { ExamDetailContent } from '@/features/exams/exam-detail-content';

export const metadata: Metadata = {
  title: 'Questions & RAG — EPSA Évaluation',
};

interface SubPageProps {
  params: Promise<{ id: string }>;
}

export default async function ExamQuestionsPage({ params }: SubPageProps) {
  const { id } = await params;
  return <ExamDetailContent examId={id} initialTab="questions" />;
}
