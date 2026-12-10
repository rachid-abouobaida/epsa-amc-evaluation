'use client';

import Link from 'next/link';
import {
  ArrowRightOutlined,
  CheckCircleOutlined,
  ExportOutlined,
  FileTextOutlined,
  PlusOutlined,
  ScanOutlined,
  SyncOutlined,
  UploadOutlined,
} from '@ant-design/icons';
import { Button, Card, Table, Tag } from 'antd';
import { useQuery } from '@tanstack/react-query';
import { PageHeader } from '@/components/shared/page-header';
import { Section } from '@/components/shared/page-header';
import { StatCard } from '@/components/shared/stat-card';
import { examApi } from '@/libs/api/evalia-api';
import type { Exam } from '@/features/exams/types';

const STATUS: Record<string, { label: string; color: string }> = {
  draft: { label: 'Brouillon', color: 'default' },
  initialized: { label: 'Initialisé', color: 'processing' },
  compiled: { label: 'Compilé', color: 'purple' },
  printed: { label: 'Imprimé', color: 'cyan' },
  scanned: { label: 'Scanné', color: 'warning' },
  corrected: { label: 'Corrigé', color: 'success' },
  exported: { label: 'Exporté', color: 'gold' },
};

function formatDate(value?: string) {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? '—'
    : date.toLocaleDateString('fr-FR', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      });
}

export function DashboardContent() {
  const { data: exams = [], isLoading } = useQuery({
    queryKey: ['exams'],
    queryFn: () => examApi.list(),
  });

  const inProgress = exams.filter((exam) =>
    ['draft', 'initialized', 'compiled', 'printed', 'scanned'].includes(
      exam.status,
    ),
  ).length;
  const corrected = exams.filter(
    (exam) => exam.status === 'corrected',
  ).length;
  const exported = exams.filter((exam) => exam.status === 'exported').length;
  const recent = exams.slice(0, 5);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Tableau de bord"
        description="Vue d’ensemble des examens, de la correction et des exports."
        extra={
          <Link href="/exams/new">
            <Button type="primary" icon={<PlusOutlined />}>
              Nouvel examen
            </Button>
          </Link>
        }
      />

      <div className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-emerald-900 via-emerald-700 to-emerald-500 p-6 text-white shadow-sm">
        <div className="pointer-events-none absolute -top-20 -right-16 h-56 w-56 rounded-full bg-white/10 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-24 left-1/3 h-56 w-56 rounded-full bg-emerald-300/10 blur-3xl" />
        <p className="text-[11px] font-semibold tracking-[0.22em] text-emerald-100 uppercase">
          EPSA Évaluation
        </p>
        <h2 className="mt-2 max-w-2xl text-2xl font-bold tracking-tight">
          Bienvenue dans votre espace d’évaluation
        </h2>
        <p className="mt-1 max-w-2xl text-sm leading-relaxed text-emerald-50/90">
          Pilotez les examens, numérisez les copies et suivez les résultats
          depuis un seul tableau de bord.
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          <Link href="/exams">
            <Button className="!border-white/30 !bg-white !font-medium !text-emerald-800 hover:!border-white hover:!bg-emerald-50">
              Voir les examens
            </Button>
          </Link>
          <Link href="/scanner">
            <Button
              ghost
              className="!border-white/40 !font-medium !text-white hover:!border-white hover:!text-white"
            >
              Numériser des copies
            </Button>
          </Link>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Examens"
          value={exams.length}
          hint="Tous les examens enregistrés"
          icon={<FileTextOutlined />}
          loading={isLoading}
        />
        <StatCard
          label="En cours"
          value={inProgress}
          hint="Brouillon, compilé, imprimé ou scanné"
          icon={<SyncOutlined />}
          loading={isLoading}
        />
        <StatCard
          label="Corrigés"
          value={corrected}
          hint="Correction terminée"
          icon={<CheckCircleOutlined />}
          loading={isLoading}
        />
        <StatCard
          label="Exportés"
          value={exported}
          hint="Résultats exportés"
          icon={<ExportOutlined />}
          loading={isLoading}
        />
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        <div className="xl:col-span-2">
          <Section
            title="Derniers examens"
            description="Accédez directement à la fiche d’un examen."
            extra={
              <Link
                href="/exams"
                className="text-xs font-semibold text-[var(--accent)] hover:underline"
              >
                Voir tout
              </Link>
            }
          >
            <Table<Exam>
              rowKey="id"
              size="small"
              loading={isLoading}
              dataSource={recent}
              pagination={false}
              columns={[
                {
                  title: 'Examen',
                  dataIndex: 'title',
                  render: (title: string, exam) => (
                    <Link
                      href={`/exams/${exam.id}`}
                      className="font-semibold text-slate-800 hover:text-[var(--accent)] dark:text-slate-100"
                    >
                      {title}
                    </Link>
                  ),
                },
                {
                  title: 'Matière',
                  dataIndex: 'subject_name',
                  width: 130,
                  render: (value?: string) => (
                    <span className="text-xs text-slate-500">
                      {value || '—'}
                    </span>
                  ),
                },
                {
                  title: 'Épreuve',
                  dataIndex: 'exam_date',
                  width: 120,
                  render: (value?: string) => (
                    <span className="text-xs text-slate-500">
                      {formatDate(value)}
                    </span>
                  ),
                },
                {
                  title: 'Statut',
                  dataIndex: 'status',
                  width: 115,
                  render: (status: string) => {
                    const config = STATUS[status] ?? {
                      label: status,
                      color: 'default',
                    };
                    return (
                      <Tag color={config.color} className="!m-0">
                        {config.label}
                      </Tag>
                    );
                  },
                },
                {
                  title: '',
                  width: 50,
                  render: (_, exam) => (
                    <Link href={`/exams/${exam.id}`} aria-label="Ouvrir">
                      <ArrowRightOutlined className="text-slate-400" />
                    </Link>
                  ),
                },
              ]}
            />
          </Section>
        </div>

        <div className="space-y-4">
          <Card
            title="Actions rapides"
            className="border-slate-200/80 shadow-xs dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="space-y-2">
              {[
                {
                  href: '/exams/new',
                  icon: <PlusOutlined />,
                  label: 'Créer un examen',
                },
                {
                  href: '/exams',
                  icon: <UploadOutlined />,
                  label: 'Importer un examen',
                },
                {
                  href: '/scanner',
                  icon: <ScanOutlined />,
                  label: 'Scanner des copies',
                },
              ].map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  className="flex items-center justify-between rounded-xl border border-slate-200 px-3 py-2.5 text-sm font-medium text-slate-700 transition-colors hover:border-[var(--accent)] hover:bg-[var(--accent-soft)] dark:border-slate-800 dark:text-slate-200"
                >
                  <span className="flex items-center gap-2">
                    <span className="text-[var(--accent)]">{item.icon}</span>
                    {item.label}
                  </span>
                  <ArrowRightOutlined className="text-slate-300" />
                </Link>
              ))}
            </div>
          </Card>

          <Card
            title="Moteur d’évaluation"
            className="border-emerald-200/70 bg-emerald-50/50 shadow-xs dark:border-emerald-900/50 dark:bg-emerald-950/20"
          >
            <p className="text-sm font-semibold text-emerald-900 dark:text-emerald-100">
              Correction optique automatisée
            </p>
            <p className="mt-1 text-xs leading-relaxed text-emerald-800/80 dark:text-emerald-200/80">
              Solution open source pour générer les sujets, scanner les copies
              et calculer les notes automatiquement.
            </p>
            <a
              href="https://www.auto-multiple-choice.net/"
              target="_blank"
              rel="noreferrer"
              className="mt-3 inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-800 hover:underline dark:text-emerald-200"
            >
              Documentation du moteur
              <ArrowRightOutlined className="text-[10px]" />
            </a>
          </Card>
        </div>
      </div>
    </div>
  );
}
