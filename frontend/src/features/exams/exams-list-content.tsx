'use client';

import { useState, useMemo } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Card,
  Input,
  Select,
  Button,
  Radio,
  Tag,
  Space,
  Dropdown,
  Row,
  Col,
  Empty,
  Typography,
  Table,
} from 'antd';
import {
  FileTextOutlined,
  PlusOutlined,
  UploadOutlined,
  SearchOutlined,
  AppstoreOutlined,
  UnorderedListOutlined,
  EditOutlined,
  ArrowRightOutlined,
  DeleteOutlined,
  DownloadOutlined,
  CalendarOutlined,
  ClockCircleOutlined,
  BookOutlined,
  CheckCircleOutlined,
  SyncOutlined,
  CloseOutlined,
} from '@ant-design/icons';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { PageHeader } from '@/components/shared/page-header';
import { StatCard } from '@/components/shared/stat-card';
import { useConfirm } from '@/components/shared/use-confirm';
import { examApi } from '@/libs/api/evalia-api';
import { ExamFilesMenu } from './components/exam-files-menu';
import { PortableImportModal } from './components/portable-import-modal';
import { ExamEditModal } from './components/exam-edit-modal';
import type { Exam } from './types';

const STATUS_CONFIG: Record<
  string,
  { label: string; color: string; border: string }
> = {
  draft: { label: 'Brouillon', color: 'default', border: '#94a3b8' },
  initialized: { label: 'Initialisé', color: 'processing', border: '#3b82f6' },
  compiled: { label: 'Compilé', color: 'purple', border: '#a855f7' },
  printed: { label: 'Imprimé', color: 'cyan', border: '#06b6d4' },
  scanned: { label: 'Scanné', color: 'warning', border: '#f59e0b' },
  corrected: { label: 'Corrigé', color: 'success', border: '#10b981' },
  exported: { label: 'Exporté', color: 'gold', border: '#eab308' },
};

export function ExamsListContent() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const confirm = useConfirm();

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<'table' | 'cards'>('table');
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [editingExam, setEditingExam] = useState<Exam | null>(null);

  // Fetch exams query
  const {
    data: exams = [],
    isLoading,
    refetch,
  } = useQuery({
    queryKey: ['exams'],
    queryFn: () => examApi.list(),
  });

  // Delete mutation
  const deleteMutation = useMutation({
    mutationFn: (id: string | number) => examApi.delete(id),
    onSuccess: () => {
      toast.success('Examen supprimé avec succès');
      queryClient.invalidateQueries({ queryKey: ['exams'] });
    },
    onError: (err: any) => {
      toast.error(err?.message || "Erreur lors de la suppression de l'examen");
    },
  });

  const handleDelete = async (exam: Exam) => {
    const confirmed = await confirm({
      title: "Supprimer l'examen ?",
      description: `Voulez-vous vraiment supprimer "${exam.title}" ? Toutes les données associées (scans, copies, résultats) seront définitivement supprimées.`,
      okText: 'Supprimer définitivement',
      danger: true,
    });
    if (confirmed) {
      await deleteMutation.mutateAsync(exam.id);
    }
  };

  const filteredExams = useMemo(() => {
    return exams.filter((e) => {
      if (statusFilter && e.status !== statusFilter) return false;
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        const titleMatch = (e.title || '').toLowerCase().includes(q);
        const subjectMatch = (e.subject_name || '').toLowerCase().includes(q);
        const teacherMatch = (e.teacher_name || '').toLowerCase().includes(q);
        return titleMatch || subjectMatch || teacherMatch;
      }
      return true;
    });
  }, [exams, search, statusFilter]);

  // Stats calculation
  const stats = useMemo(() => {
    const total = exams.length;
    const inProgress = exams.filter((e) =>
      ['draft', 'initialized', 'compiled', 'printed', 'scanned'].includes(
        e.status,
      ),
    ).length;
    const corrected = exams.filter((e) => e.status === 'corrected').length;
    const exported = exams.filter((e) => e.status === 'exported').length;
    return { total, inProgress, corrected, exported };
  }, [exams]);

  const formatDate = (dateStr?: string) => {
    if (!dateStr) return '—';
    try {
      return new Date(dateStr).toLocaleDateString('fr-FR', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
      });
    } catch {
      return dateStr;
    }
  };

  const formatDuration = (mins?: number) => {
    if (!mins) return '—';
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    if (h > 0 && m > 0) return `${h}h ${m}m`;
    if (h > 0) return `${h}h`;
    return `${m} min`;
  };

  const getStatusBadge = (status: string) => {
    const config = STATUS_CONFIG[status] || {
      label: status,
      color: 'default',
      border: '#94a3b8',
    };
    return <Tag color={config.color}>{config.label}</Tag>;
  };

  // Table columns
  const columns = [
    {
      title: 'Titre de l’examen',
      dataIndex: 'title',
      key: 'title',
      render: (text: string, record: Exam) => (
        <div className="orientation-horizontal flex items-center gap-3 py-1">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600 dark:bg-emerald-950/40">
            <FileTextOutlined className="text-base" />
          </div>
          <div>
            <Link
              href={`/exams/${record.id}`}
              className="font-medium text-slate-800 hover:text-emerald-600 dark:text-slate-100"
            >
              {text}
            </Link>
            <div className="text-xs text-slate-400">
              {record.subject_name || 'Matière non spécifiée'}
            </div>
          </div>
        </div>
      ),
    },
    {
      title: 'Date épreuve',
      dataIndex: 'exam_date',
      key: 'exam_date',
      width: 130,
      render: (val: string) => (
        <span className="text-xs text-slate-600 dark:text-slate-300">
          {formatDate(val)}
        </span>
      ),
    },
    {
      title: 'Durée',
      dataIndex: 'duration_minutes',
      key: 'duration_minutes',
      width: 100,
      render: (val: number) => (
        <span className="text-xs text-slate-600 dark:text-slate-300">
          {formatDuration(val)}
        </span>
      ),
    },
    {
      title: 'Statut',
      dataIndex: 'status',
      key: 'status',
      width: 120,
      render: (val: string) => getStatusBadge(val),
    },
    {
      title: 'Créé le',
      dataIndex: 'created_at',
      key: 'created_at',
      width: 120,
      render: (val: string) => (
        <span className="text-xs text-slate-400">{formatDate(val)}</span>
      ),
    },
    {
      title: 'Actions',
      key: 'actions',
      width: 180,
      align: 'right' as const,
      render: (_: any, record: Exam) => {
        const portableItems = [
          {
            key: 'zip',
            label: (
              <a
                href={examApi.exportPortableUrl(record.id, 'zip')}
                download={`exam-${record.id}-portable.zip`}
              >
                Exporter en ZIP (.zip)
              </a>
            ),
          },
          {
            key: 'tar',
            label: (
              <a
                href={examApi.exportPortableUrl(record.id, 'tar')}
                download={`exam-${record.id}-portable.tar`}
              >
                Exporter en TAR (.tar)
              </a>
            ),
          },
        ];

        return (
          <Space
            orientation="horizontal"
            size="small"
            onClick={(e) => e.stopPropagation()}
          >
            <Button
              type="text"
              size="small"
              icon={<EditOutlined />}
              title="Modifier"
              onClick={() => setEditingExam(record)}
            />
            <ExamFilesMenu examId={record.id} />
            <Dropdown menu={{ items: portableItems }} placement="bottomRight">
              <Button
                type="text"
                size="small"
                icon={<DownloadOutlined />}
                title="Exporter l'archive portable"
              />
            </Dropdown>
            <Button
              type="primary"
              size="small"
              icon={<ArrowRightOutlined />}
              onClick={() => router.push(`/exams/${record.id}`)}
              title="Ouvrir l'examen"
            />
            <Button
              type="text"
              danger
              size="small"
              icon={<DeleteOutlined />}
              title="Supprimer"
              onClick={() => handleDelete(record)}
            />
          </Space>
        );
      },
    },
  ];

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <PageHeader
        title="Liste des examens"
        description={`${filteredExams.length} examen(s) disponible(s)`}
        extra={
          <Space orientation="horizontal" size="middle">
            <Button
              icon={<UploadOutlined />}
              onClick={() => setImportModalOpen(true)}
            >
              Importer un examen
            </Button>
            <Link href="/exams/new">
              <Button type="primary" icon={<PlusOutlined />}>
                Nouvel examen
              </Button>
            </Link>
          </Space>
        }
      />

      {/* KPI Stats Bar */}
      <Row gutter={[16, 16]}>
        <Col xs={12} sm={6} lg={6}>
          <StatCard
            label="Total examens"
            value={stats.total}
            icon={<FileTextOutlined />}
          />
        </Col>
        <Col xs={12} sm={6} lg={6}>
          <StatCard
            label="En cours"
            value={stats.inProgress}
            icon={<SyncOutlined />}
          />
        </Col>
        <Col xs={12} sm={6} lg={6}>
          <StatCard
            label="Corrigés"
            value={stats.corrected}
            icon={<CheckCircleOutlined />}
          />
        </Col>
        <Col xs={12} sm={6} lg={6}>
          <StatCard
            label="Exportés"
            value={stats.exported}
            icon={<DownloadOutlined />}
          />
        </Col>
      </Row>

      {/* Filter and Search Bar */}
      <Card className="border-slate-200 shadow-xs dark:border-slate-800">
        <Row gutter={[16, 12]} align="middle" justify="space-between">
          <Col xs={24} md={10} lg={8}>
            <Input
              placeholder="Rechercher par titre, matière..."
              prefix={<SearchOutlined className="text-slate-400" />}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              allowClear
            />
          </Col>
          <Col xs={16} md={8} lg={6}>
            <Select
              placeholder="Tous les statuts"
              allowClear
              value={statusFilter}
              onChange={setStatusFilter}
              className="w-full"
              options={[
                { value: 'draft', label: 'Brouillon' },
                { value: 'initialized', label: 'Initialisé' },
                { value: 'compiled', label: 'Compilé' },
                { value: 'printed', label: 'Imprimé' },
                { value: 'scanned', label: 'Scanné' },
                { value: 'corrected', label: 'Corrigé' },
                { value: 'exported', label: 'Exporté' },
              ]}
            />
          </Col>
          <Col
            xs={8}
            md={6}
            lg={4}
            className="flex items-center justify-end gap-2"
          >
            <Radio.Group
              value={viewMode}
              onChange={(e) => setViewMode(e.target.value)}
              buttonStyle="solid"
            >
              <Radio.Button value="table">
                <UnorderedListOutlined />
              </Radio.Button>
              <Radio.Button value="cards">
                <AppstoreOutlined />
              </Radio.Button>
            </Radio.Group>
            {(search || statusFilter) && (
              <Button
                type="text"
                danger
                size="small"
                icon={<CloseOutlined />}
                onClick={() => {
                  setSearch('');
                  setStatusFilter(null);
                }}
              >
                Réinitialiser
              </Button>
            )}
          </Col>
        </Row>
      </Card>

      {/* Table view */}
      {viewMode === 'table' ? (
        <Card className="border-slate-200 p-0 shadow-xs dark:border-slate-800">
          <Table<Exam>
            columns={columns}
            dataSource={filteredExams}
            rowKey="id"
            loading={isLoading}
            pagination={{ pageSize: 10 }}
            onRow={(record) => ({
              onClick: () => router.push(`/exams/${record.id}`),
              className:
                'cursor-pointer hover:bg-slate-50/50 dark:hover:bg-slate-800/50',
            })}
          />
        </Card>
      ) : (
        /* Cards view */
        <div>
          {filteredExams.length === 0 ? (
            <Card className="py-12 text-center">
              <Empty description="Aucun examen trouvé" />
            </Card>
          ) : (
            <Row gutter={[16, 16]}>
              {filteredExams.map((exam) => {
                const config = STATUS_CONFIG[exam.status] || {
                  label: exam.status,
                  color: 'default',
                  border: '#94a3b8',
                };
                const portableItems = [
                  {
                    key: 'zip',
                    label: (
                      <a
                        href={examApi.exportPortableUrl(exam.id, 'zip')}
                        download={`exam-${exam.id}-portable.zip`}
                      >
                        Exporter en ZIP (.zip)
                      </a>
                    ),
                  },
                  {
                    key: 'tar',
                    label: (
                      <a
                        href={examApi.exportPortableUrl(exam.id, 'tar')}
                        download={`exam-${exam.id}-portable.tar`}
                      >
                        Exporter en TAR (.tar)
                      </a>
                    ),
                  },
                ];

                return (
                  <Col xs={24} sm={12} lg={8} key={exam.id}>
                    <Card
                      hoverable
                      className="flex h-full flex-col justify-between overflow-hidden border-slate-200 pt-0 dark:border-slate-800"
                      style={{ borderTop: `4px solid ${config.border}` }}
                      onClick={() => router.push(`/exams/${exam.id}`)}
                    >
                      <div>
                        <div className="mb-3 flex items-start justify-between gap-2">
                          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 font-bold text-emerald-600 dark:bg-emerald-950/40">
                            <FileTextOutlined className="text-lg" />
                          </div>
                          <Tag color={config.color}>{config.label}</Tag>
                        </div>

                        <Typography.Title
                          level={5}
                          className="!mb-1 truncate text-slate-800 dark:text-slate-100"
                          title={exam.title}
                        >
                          {exam.title}
                        </Typography.Title>

                        <div className="mb-3 flex items-center gap-1.5 text-xs text-slate-500">
                          <BookOutlined className="text-emerald-600" />
                          <span>{exam.subject_name || 'Matière générale'}</span>
                        </div>

                        <div className="mb-4 flex flex-wrap gap-2 text-xs">
                          <Tag icon={<CalendarOutlined />}>
                            {formatDate(exam.exam_date)}
                          </Tag>
                          <Tag icon={<ClockCircleOutlined />}>
                            {formatDuration(exam.duration_minutes)}
                          </Tag>
                        </div>
                      </div>

                      <div
                        className="flex items-center justify-between border-t border-slate-100 pt-3 dark:border-slate-800"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <Space orientation="horizontal" size="small">
                          <Button
                            size="small"
                            type="text"
                            icon={<EditOutlined />}
                            onClick={() => setEditingExam(exam)}
                          >
                            Modifier
                          </Button>
                          <ExamFilesMenu examId={exam.id} />
                          <Dropdown
                            menu={{ items: portableItems }}
                            placement="bottomRight"
                          >
                            <Button
                              size="small"
                              type="text"
                              icon={<DownloadOutlined />}
                            />
                          </Dropdown>
                          <Button
                            size="small"
                            type="text"
                            danger
                            icon={<DeleteOutlined />}
                            onClick={() => handleDelete(exam)}
                          />
                        </Space>

                        <Link href={`/exams/${exam.id}`}>
                          <Button
                            type="primary"
                            size="small"
                            icon={<ArrowRightOutlined />}
                          >
                            Ouvrir
                          </Button>
                        </Link>
                      </div>
                    </Card>
                  </Col>
                );
              })}
            </Row>
          )}
        </div>
      )}

      {/* Modals */}
      <PortableImportModal
        open={importModalOpen}
        onClose={() => setImportModalOpen(false)}
        onSuccess={() => refetch()}
      />

      <ExamEditModal
        exam={editingExam}
        open={Boolean(editingExam)}
        onClose={() => setEditingExam(null)}
        onSuccess={() => refetch()}
      />
    </div>
  );
}
