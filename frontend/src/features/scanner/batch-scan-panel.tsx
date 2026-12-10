'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  Button,
  Card,
  Form,
  InputNumber,
  Modal,
  Progress,
  Select,
  Space,
  Tag,
  Typography,
} from 'antd';
import {
  CheckCircleOutlined,
  FilePdfOutlined,
  FolderOpenOutlined,
  LoadingOutlined,
  PauseCircleOutlined,
  ScanOutlined,
  ThunderboltOutlined,
} from '@ant-design/icons';
import { toast } from 'sonner';
import { scannerApi } from '@/libs/api/evalia-api';

type BatchStatus =
  | 'running'
  | 'cancelling'
  | 'completed'
  | 'cancelled'
  | 'error';

interface BatchFile {
  name: string;
  size: number;
  copy: number;
}

interface BatchJob {
  id: string;
  status: BatchStatus;
  folder: string;
  copies: number;
  pagesPerCopy: number;
  totalPages: number;
  pagesDone: number;
  copiesDone: number;
  currentCopy: number;
  currentPage: number;
  progress: number;
  speedMs: number;
  startedAt: number;
  finishedAt: number | null;
  elapsedMs: number;
  etaMs: number;
  throughput: number;
  error: string | null;
  files: BatchFile[];
}

export interface BatchScanPanelProps {
  onOpenFolder: (folder: string) => void;
  onRefreshFiles: () => void;
}

function formatDuration(ms: number) {
  const totalSeconds = Math.max(0, Math.round(ms / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  if (!minutes) return `${seconds} s`;
  return `${minutes} min ${String(seconds).padStart(2, '0')} s`;
}

function formatSize(bytes: number) {
  if (!bytes) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} Ko`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} Mo`;
}

function isActive(status: BatchStatus) {
  return status === 'running' || status === 'cancelling';
}

function statusTag(job: BatchJob) {
  switch (job.status) {
    case 'running':
      return <Tag color="processing">En cours</Tag>;
    case 'cancelling':
      return <Tag color="warning">Arrêt en cours</Tag>;
    case 'completed':
      return (
        <Tag color="success" icon={<CheckCircleOutlined />}>
          Terminé
        </Tag>
      );
    case 'cancelled':
      return <Tag color="default">Interrompu</Tag>;
    case 'error':
      return <Tag color="error">Erreur</Tag>;
  }
}

export function BatchScanPanel({
  onOpenFolder,
  onRefreshFiles,
}: BatchScanPanelProps) {
  const [job, setJob] = useState<BatchJob | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [starting, setStarting] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [form] = Form.useForm();
  const completedRef = useRef(false);
  const startedHereRef = useRef(false);

  const copies = Form.useWatch('copies', form) ?? 25;
  const pagesPerCopy = Form.useWatch('pagesPerCopy', form) ?? 4;
  const speedMs = Form.useWatch('speedMs', form) ?? 900;
  const totalPages = Number(copies) * Number(pagesPerCopy);
  const estimatedMs = Number(copies) * Number(pagesPerCopy) * Number(speedMs);

  // Reprend un lot encore actif après un rechargement de la page.
  useEffect(() => {
    let cancelled = false;
    scannerApi
      .getActiveBatch()
      .then((data) => {
        if (cancelled) return;
        const current = data?.job as BatchJob | undefined;
        if (current && isActive(current.status)) {
          startedHereRef.current = false;
          completedRef.current = false;
          setJob(current);
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  // Suivi en temps réel du lot.
  useEffect(() => {
    if (!job || !isActive(job.status)) return;

    let cancelled = false;
    const tick = async () => {
      try {
        const data = await scannerApi.getBatch(job.id);
        if (cancelled) return;
        const next = data?.job as BatchJob | undefined;
        if (!next) return;
        setJob(next);

        if (next.status === 'completed' && !completedRef.current) {
          completedRef.current = true;
          onRefreshFiles();
          if (startedHereRef.current) {
            toast.success(
              `Lot terminé : ${next.copiesDone} copies, ${next.pagesDone} pages.`,
            );
          }
        }
      } catch {
        // On laisse le prochain tick réessayer sans interrompre l'affichage.
      }
    };

    const interval = window.setInterval(tick, 900);
    return () => {
      cancelled = true;
      window.clearInterval(interval);
    };
  }, [job?.id, job?.status, onRefreshFiles]);

  const openSettings = useCallback(() => {
    form.setFieldsValue({
      copies: 25,
      pagesPerCopy: 4,
      speedMs: 900,
      format: 'application/pdf',
      resolution: 300,
      colorMode: 'Color',
    });
    setSettingsOpen(true);
  }, [form]);

  const startBatch = async (values: {
    copies: number;
    pagesPerCopy: number;
    speedMs: number;
    format: string;
    resolution: number;
    colorMode: string;
  }) => {
    setStarting(true);
    try {
      const data = await scannerApi.startBatch(values);
      const next = data?.job as BatchJob | undefined;
      if (!next) throw new Error('Le lot n’a pas pu démarrer.');
      startedHereRef.current = true;
      completedRef.current = false;
      setJob(next);
      setSettingsOpen(false);
      toast.success(
        `Lot lancé : ${next.copies} copies, ${next.totalPages} pages.`,
      );
    } catch (error: unknown) {
      toast.error(
        error instanceof Error
          ? error.message
          : 'Impossible de lancer le lot de numérisation.',
      );
    } finally {
      setStarting(false);
    }
  };

  const cancelBatch = async () => {
    if (!job) return;
    setCancelling(true);
    try {
      const data = await scannerApi.cancelBatch(job.id);
      if (data?.job) setJob(data.job as BatchJob);
      toast.info('Arrêt du lot demandé.');
    } catch (error: unknown) {
      toast.error(
        error instanceof Error ? error.message : 'Impossible d’arrêter le lot.',
      );
    } finally {
      setCancelling(false);
    }
  };

  const openFolder = () => {
    if (!job) return;
    onRefreshFiles();
    onOpenFolder(job.folder);
  };

  const running = job ? isActive(job.status) : false;
  const progressStatus =
    job?.status === 'completed'
      ? 'success'
      : job?.status === 'error'
        ? 'exception'
        : job?.status === 'cancelled'
          ? 'normal'
          : 'active';

  const description = useMemo(() => {
    if (!job) {
      return 'Simulez un chargeur automatique : les copies défilent page par page, avec un débit et une durée proches du réel.';
    }
    if (running) {
      return `Copie ${job.currentCopy} / ${job.copies} · page ${job.currentPage} / ${job.pagesPerCopy} · ${job.throughput} pages/min`;
    }
    if (job.status === 'completed') {
      return `${job.copiesDone} copies numérisées en ${formatDuration(job.elapsedMs)}.`;
    }
    if (job.status === 'cancelled') {
      return `${job.copiesDone} copies et ${job.pagesDone} pages numérisées avant l’arrêt.`;
    }
    return job.error || 'La numérisation du lot a échoué.';
  }, [job, running]);

  return (
    <>
      <Card className="border-emerald-200/70 bg-gradient-to-r from-emerald-50/70 via-white to-white shadow-xs dark:border-emerald-900/50 dark:from-emerald-950/20 dark:via-slate-900 dark:to-slate-900">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex min-w-0 items-start gap-3">
            <span
              className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl ${
                running
                  ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/50 dark:text-emerald-300'
                  : 'bg-emerald-50 text-emerald-600 dark:bg-emerald-950/50 dark:text-emerald-300'
              }`}
            >
              {running ? (
                <LoadingOutlined spin className="text-xl" />
              ) : (
                <ScanOutlined className="text-xl" />
              )}
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <Typography.Title level={5} className="!mb-0">
                  Numérisation en lot
                </Typography.Title>
                {job ? statusTag(job) : <Tag color="default">Prêt</Tag>}
              </div>
              <p className="mt-1 max-w-3xl text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                {description}
              </p>
            </div>
          </div>

          <Space wrap>
            {!running ? (
              <Button
                type="primary"
                icon={<ThunderboltOutlined />}
                onClick={openSettings}
              >
                {job ? 'Nouveau lot' : 'Lancer un lot'}
              </Button>
            ) : (
              <Button
                danger
                icon={<PauseCircleOutlined />}
                loading={cancelling}
                onClick={() => void cancelBatch()}
              >
                Arrêter
              </Button>
            )}
            {job && !running ? (
              <Button icon={<FolderOpenOutlined />} onClick={openFolder}>
                Ouvrir le dossier
              </Button>
            ) : null}
          </Space>
        </div>

        {job ? (
          <div className="mt-4 space-y-3">
            <Progress
              percent={job.progress}
              status={progressStatus}
              strokeColor="#15803d"
              trailColor="rgba(148, 163, 184, 0.25)"
            />

            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {[
                {
                  label: 'Copies',
                  value: `${job.copiesDone} / ${job.copies}`,
                },
                {
                  label: 'Pages',
                  value: `${job.pagesDone} / ${job.totalPages}`,
                },
                {
                  label: 'Débit',
                  value: `${job.throughput} pages/min`,
                },
                {
                  label: job.status === 'completed' ? 'Durée' : 'Restant',
                  value:
                    job.status === 'completed'
                      ? formatDuration(job.elapsedMs)
                      : `~${formatDuration(job.etaMs)}`,
                },
              ].map((item) => (
                <div
                  key={item.label}
                  className="rounded-xl border border-slate-200/80 bg-white/80 px-3 py-2 dark:border-slate-800 dark:bg-slate-900/60"
                >
                  <span className="block text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
                    {item.label}
                  </span>
                  <span className="mt-0.5 block text-sm font-bold text-slate-800 dark:text-slate-100">
                    {item.value}
                  </span>
                </div>
              ))}
            </div>

            {job.files.length > 0 ? (
              <div className="rounded-xl border border-slate-200/80 bg-white/70 p-2.5 dark:border-slate-800 dark:bg-slate-900/50">
                <div className="mb-1.5 flex items-center gap-2 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  <FilePdfOutlined className="text-red-500" />
                  Dernières copies numérisées
                </div>
                <div className="grid gap-1 sm:grid-cols-2">
                  {job.files
                    .slice(-6)
                    .reverse()
                    .map((file) => (
                      <div
                        key={file.name}
                        className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-2 py-1 text-[11px] dark:bg-slate-800/60"
                      >
                        <span className="truncate font-mono text-slate-600 dark:text-slate-300">
                          {file.name}
                        </span>
                        <span className="shrink-0 text-slate-400">
                          {formatSize(file.size)}
                        </span>
                      </div>
                    ))}
                </div>
              </div>
            ) : null}

            {job.status === 'completed' ? (
              <Alert
                type="success"
                showIcon
                title={`Lot terminé en ${formatDuration(job.elapsedMs)}`}
                description={`${job.copiesDone} copies et ${job.pagesDone} pages générées dans le dossier ${job.folder}.`}
              />
            ) : null}
            {job.status === 'cancelled' ? (
              <Alert
                type="warning"
                showIcon
                title="Lot interrompu"
                description={`${job.copiesDone} copies et ${job.pagesDone} pages déjà numérisées.`}
              />
            ) : null}
            {job.status === 'error' ? (
              <Alert type="error" showIcon title="Erreur de numérisation" description={job.error} />
            ) : null}
          </div>
        ) : null}
      </Card>

      <Modal
        open={settingsOpen}
        title={
          <div className="flex items-center gap-2">
            <ScanOutlined className="text-emerald-600" />
            <span>Configurer le lot de numérisation</span>
          </div>
        }
        onCancel={() => setSettingsOpen(false)}
        onOk={() => form.submit()}
        okText="Lancer la numérisation"
        cancelText="Annuler"
        confirmLoading={starting}
        destroyOnHidden
      >
        <Alert
          type="info"
          showIcon
          className="!mb-4"
          title="Numérisation simulée en temps réel"
          description="Les pages sont générées progressivement, avec un débit proche d’un scanner de production."
        />

        <Form
          form={form}
          layout="vertical"
          onFinish={startBatch}
          initialValues={{
            copies: 25,
            pagesPerCopy: 4,
            speedMs: 900,
            format: 'application/pdf',
            resolution: 300,
            colorMode: 'Color',
          }}
        >
          <div className="grid grid-cols-2 gap-3">
            <Form.Item name="copies" label="Nombre de copies">
              <Select
                options={[
                  { value: 10, label: '10 copies (40 pages)' },
                  { value: 25, label: '25 copies (100 pages)' },
                  { value: 50, label: '50 copies (200 pages)' },
                  { value: 100, label: '100 copies (400 pages)' },
                ]}
              />
            </Form.Item>
            <Form.Item name="pagesPerCopy" label="Pages par copie">
              <InputNumber min={1} max={8} className="!w-full" />
            </Form.Item>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <Form.Item name="speedMs" label="Cadence">
              <Select
                options={[
                  { value: 900, label: 'Réaliste (~ 1 page/s)' },
                  { value: 300, label: 'Rapide (~ 3 pages/s)' },
                  { value: 80, label: 'Turbo (démo)' },
                ]}
              />
            </Form.Item>
            <Form.Item name="format" label="Format de sortie">
              <Select
                options={[
                  { value: 'application/pdf', label: 'PDF par copie' },
                  { value: 'image/jpeg', label: 'Images JPEG' },
                ]}
              />
            </Form.Item>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <Form.Item name="resolution" label="Résolution">
              <Select
                options={[
                  { value: 150, label: '150 DPI' },
                  { value: 200, label: '200 DPI' },
                  { value: 300, label: '300 DPI' },
                  { value: 600, label: '600 DPI' },
                ]}
              />
            </Form.Item>
            <Form.Item name="colorMode" label="Mode couleur">
              <Select
                options={[
                  { value: 'Color', label: 'Couleur' },
                  { value: 'Grayscale', label: 'Niveaux de gris' },
                  { value: 'BlackAndWhite', label: 'Noir et blanc' },
                ]}
              />
            </Form.Item>
          </div>

          <div className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600 dark:bg-slate-800/60 dark:text-slate-300">
            {totalPages} pages au total · durée estimée ~
            {formatDuration(estimatedMs)}
          </div>
        </Form>
      </Modal>
    </>
  );
}
