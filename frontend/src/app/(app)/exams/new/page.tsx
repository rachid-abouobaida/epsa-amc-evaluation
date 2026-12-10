import type { Metadata } from 'next';
import { ExamCreateContent } from '@/features/exams/exam-create-content';

export const metadata: Metadata = {
  title: 'Nouvel examen — EPSA Évaluation',
  description: 'Création d’un nouvel examen',
};

export default function NewExamPage() {
  return <ExamCreateContent />;
}
