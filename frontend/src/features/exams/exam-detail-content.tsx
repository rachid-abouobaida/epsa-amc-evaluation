'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Card, Tabs, Button, Tag, Typography, Space, Spin } from 'antd';
import {
  ArrowLeftOutlined,
  EditOutlined,
  UsergroupAddOutlined,
  QuestionCircleOutlined,
  PlayCircleOutlined,
  BarChartOutlined,
  FileTextOutlined,
} from '@ant-design/icons';
import { useQuery } from '@tanstack/react-query';
import { examApi } from '@/libs/api/evalia-api';
import { StudentsPanel } from '@/features/students/components/students-panel';
import { QuestionsPanel } from '@/features/questions/components/questions-panel';
import { WorkflowPanel } from '@/features/workflow/components/workflow-panel';
import { ResultsPanel } from '@/features/results/components/results-panel';
import { ExamEditModal } from './components/exam-edit-modal';
import type { Exam } from './types';

interface ExamDetailContentProps {
  examId: string | number;
  initialTab?: string;
}

const STATUS_CONFIG: Record<string, { label: string; color: string }> = {
  draft: { label: 'Brouillon', color: 'default' },
  initialized: { label: 'Initialisé', color: 'processing' },
  compiled: { label: 'Compilé', color: 'purple' },
  printed: { label: 'Imprimé', color: 'cyan' },
  scanned: { label: 'Scanné', color: 'warning' },
  corrected: { label: 'Corrigé', color: 'success' },
  exported: { label: 'Exporté', color: 'gold' },
};

export function ExamDetailContent({
  examId,
  initialTab = 'students',
}: ExamDetailContentProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const currentTab = searchParams.get('tab') || initialTab;

  const [activeTab, setActiveTab] = useState(currentTab);
  const [editModalOpen, setEditModalOpen] = useState(false);

  const {
    data: exam,
    isLoading,
    refetch,
  } = useQuery({
    queryKey: ['exam', examId],
    queryFn: () => examApi.get(examId),
  });

  const handleTabChange = (key: string) => {
    setActiveTab(key);
    router.replace(`/exams/${examId}?tab=${key}`);
  };

  if (isLoading) {
    return (
      <div className="py-20 text-center">
        <Spin size="large" />
      </div>
    );
  }

  if (!exam) {
    return (
      <Card className="py-12 text-center">
        <Typography.Title level={4}>Examen introuvable</Typography.Title>
        <Link href="/exams">
          <Button type="primary">Retour à la liste des examens</Button>
        </Link>
      </Card>
    );
  }

  const statusInfo = STATUS_CONFIG[exam.status] || {
    label: exam.status,
    color: 'default',
  };

  return (
    <div className="space-y-6">
      {/* Top Breadcrumb & Header */}
      <div>
        <Link
          href="/exams"
          className="mb-2 inline-flex items-center gap-1.5 text-xs text-slate-500 hover:text-emerald-600"
        >
          <ArrowLeftOutlined />
          <span>Retour aux examens</span>
        </Link>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-600 font-bold text-white">
              <FileTextOutlined className="text-xl" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <Typography.Title
                  level={4}
                  className="!mb-0 text-slate-800 dark:text-slate-100"
                >
                  {exam.title}
                </Typography.Title>
                <Tag color={statusInfo.color}>{statusInfo.label}</Tag>
              </div>
              <div className="text-xs text-slate-500">
                {exam.subject_name || 'Matière générale'}
                {exam.teacher_name
                  ? ` • Enseignant : ${exam.teacher_name}`
                  : ''}
                {exam.exam_date
                  ? ` • Épreuve du ${exam.exam_date.substring(0, 10)}`
                  : ''}
              </div>
            </div>
          </div>

          <Button
            icon={<EditOutlined />}
            onClick={() => setEditModalOpen(true)}
          >
            Modifier l'examen
          </Button>
        </div>
      </div>

      {/* Main Tabs Navigation */}
      <Tabs
        activeKey={activeTab}
        onChange={handleTabChange}
        type="card"
        className="exam-detail-tabs"
        items={[
          {
            key: 'students',
            label: (
              <span className="flex items-center gap-1.5 px-2">
                <UsergroupAddOutlined />
                <span>Candidats</span>
              </span>
            ),
            children: <StudentsPanel examId={examId} />,
          },
          {
            key: 'questions',
            label: (
              <span className="flex items-center gap-1.5 px-2">
                <QuestionCircleOutlined />
                <span>Questions & RAG</span>
              </span>
            ),
            children: (
              <QuestionsPanel
                examId={examId}
                examLanguage={exam.language || 'fr'}
              />
            ),
          },
          {
            key: 'workflow',
            label: (
              <span className="flex items-center gap-1.5 px-2">
                <PlayCircleOutlined />
                <span>Flux AMC Workflow</span>
              </span>
            ),
            children: (
              <WorkflowPanel
                examId={examId}
                examStatus={exam.status}
                copyMode={exam.copy_mode}
                isActive={activeTab === 'workflow'}
                onUpdated={() => refetch()}
              />
            ),
          },
          {
            key: 'results',
            label: (
              <span className="flex items-center gap-1.5 px-2">
                <BarChartOutlined />
                <span>Résultats & Analyses</span>
              </span>
            ),
            children: <ResultsPanel examId={examId} />,
          },
        ]}
      />

      <ExamEditModal
        exam={exam}
        open={editModalOpen}
        onClose={() => setEditModalOpen(false)}
        onSuccess={() => refetch()}
      />
    </div>
  );
}
