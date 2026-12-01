import type { Metadata } from 'next';
import { ExamCreateContent } from '@/features/exams/exam-create-content';

export const metadata: Metadata = {
  title: 'Nouvel examen — EVALIA',
  description: 'Création d’un nouvel examen AMC',
};

export default function NewExamPage() {
  return <ExamCreateContent />;
}
