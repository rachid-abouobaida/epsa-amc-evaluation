'use client';

import { useState, useEffect, useRef } from 'react';
import {
  Button,
  Upload,
  Typography,
  Space,
  Tag,
  Alert,
  Timeline,
  Popconfirm,
  Modal,
  Spin,
  Tooltip,
  Progress,
} from 'antd';
import {
  SettingOutlined,
  ScanOutlined,
  CheckCircleOutlined,
  PrinterOutlined,
  FileDoneOutlined,
  UploadOutlined,
  DeleteOutlined,
  FilePdfOutlined,
  FileTextOutlined,
  InboxOutlined,
  CheckOutlined,
  LeftOutlined,
  RightOutlined,
  EyeOutlined,
  DownloadOutlined,
} from '@ant-design/icons';
import { useQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import { amcApi, scanApi } from '@/libs/api/evalia-api';

interface WorkflowPanelProps {
  examId: string | number;
  examStatus?: string;
  copyMode?: string;
  onUpdated?: () => void;
  isActive?: boolean;
}

const WORKFLOW_STEPS = [
  {
    title: 'Générer les sujets',
    description: 'Choisir le mode et produire les copies.',
    icon: <SettingOutlined />,
  },
  {
    title: 'Scanner les copies',
    description: 'Téléverser puis analyser les scans.',
    icon: <ScanOutlined />,
  },
  {
    title: 'Corriger & exporter',
    description: 'Calculer les notes et récupérer les résultats.',
    icon: <CheckCircleOutlined />,
  },
];

function getStepForStatus(status: string): number {
  if (status === 'printed' || status === 'scanned') return 1;
  if (status === 'corrected' || status === 'exported') return 2;
  return 0;
}

function getCompletedSteps(status: string): Set<number> {
  if (status === 'exported') return new Set([0, 1, 2]);
  if (status === 'corrected') return new Set([0, 1]);
  if (status === 'printed' || status === 'scanned') return new Set([0]);
  return new Set();
}

const BULK_UPLOAD_THRESHOLD = 100;
const BULK_UPLOAD_BATCH_SIZE = 50;

const CORRECTION_STEPS = [
  { key: 'analyse', label: 'Analyse OMR des scans' },
  { key: 'note', label: 'Calcul des notes' },
  { key: 'associate', label: 'Association des candidats' },
  { key: 'annotate', label: 'Génération des copies annotées' },
  { key: 'exportOds', label: 'Export ODS' },
  { key: 'exportCsv', label: 'Export CSV' },
] as const;

type CorrectionStepKey = (typeof CORRECTION_STEPS)[number]['key'];
type CorrectionStepStatus = 'pending' | 'running' | 'done' | 'error';
type CorrectionStepState = {
  key: CorrectionStepKey;
  label: string;
  status: CorrectionStepStatus;
  percent?: number;
  detail?: string;
};

function createCorrectionSteps(): CorrectionStepState[] {
  return CORRECTION_STEPS.map(({ key, label }) => ({
    key,
    label,
    status: 'pending',
  }));
}

function getJobProgress(progress: unknown): number | undefined {
  const value =
    typeof progress === 'number'
      ? progress
      : progress && typeof progress === 'object'
        ? Number((progress as { percent?: unknown }).percent)
        : Number.NaN;
  return Number.isFinite(value)
    ? Math.max(0, Math.min(100, Math.round(value)))
    : undefined;
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} o`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} Ko`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} Mo`;
}

export function WorkflowPanel({
  examId,
  examStatus = 'draft',
  copyMode: initialCopyMode = 'named',
  onUpdated,
  isActive = true,
}: WorkflowPanelProps) {
  const [currentStep, setCurrentStep] = useState(() =>
    getStepForStatus(examStatus),
  );
  const [selectedCopyMode, setSelectedCopyMode] = useState<string>(
    initialCopyMode || 'named',
  );

  // Step 1: Generation progress state
  const [generating, setGenerating] = useState(false);
  const [genSteps, setGenSteps] = useState<
    Array<{
      key: string;
      label: string;
      status: 'wait' | 'process' | 'finish' | 'error';
    }>
  >([
    { key: 'init', label: 'Initialisation du projet d’évaluation', status: 'wait' },
    { key: 'prepare', label: 'Compilation LaTeX & Calage', status: 'wait' },
    { key: 'print', label: 'Génération du PDF des épreuves', status: 'wait' },
  ]);

  // Step 2: Scan state
  const [analyzing, setAnalyzing] = useState(false);
  const [scanFiles, setScanFiles] = useState<File[]>([]);
  const [uploadingScans, setUploadingScans] = useState(false);
  const [uploadComplete, setUploadComplete] = useState(false);
  const [uploadTotalCount, setUploadTotalCount] = useState(0);
  const [uploadProcessedCount, setUploadProcessedCount] = useState(0);
  const [uploadAttemptedCount, setUploadAttemptedCount] = useState(0);
  const [uploadBatchCurrent, setUploadBatchCurrent] = useState(0);
  const [uploadBatchTotal, setUploadBatchTotal] = useState(0);
  const [uploadErrors, setUploadErrors] = useState<
    Array<{ batchIndex: number | null; message: string }>
  >([]);
  const [bulkExecution, setBulkExecution] = useState<any | null>(null);
  const [retryingBatchIndex, setRetryingBatchIndex] = useState<number | null>(
    null,
  );
  // Step 3: Correction pipeline state
  const initialCorrectionDone =
    examStatus === 'corrected' || examStatus === 'exported';
  const [correcting, setCorrecting] = useState(false);
  const [correctionDone, setCorrectionDone] = useState(initialCorrectionDone);
  const [correctionError, setCorrectionError] = useState<string | null>(null);
  const [correctionSteps, setCorrectionSteps] = useState<CorrectionStepState[]>(
    () =>
      initialCorrectionDone
        ? createCorrectionSteps().map((step) => ({
            ...step,
            status: 'done' as const,
            detail: 'Terminé',
          }))
        : createCorrectionSteps(),
  );
  const [previewFile, setPreviewFile] = useState<any | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const holdStepAfterGeneration = useRef(false);
  const wasActive = useRef(isActive);

  // Queries
  const { data: scans = [], refetch: refetchScans } = useQuery({
    queryKey: ['scans', examId],
    queryFn: () => scanApi.list(examId),
  });

  const { data: files = [], refetch: refetchFiles } = useQuery({
    queryKey: ['amcFiles', examId],
    queryFn: () => amcApi.files(examId),
  });

  // Automatically adjust current step based on exam status
  useEffect(() => {
    if (!isActive) {
      wasActive.current = false;
      return;
    }

    if (!wasActive.current) {
      holdStepAfterGeneration.current = false;
      setCurrentStep(getStepForStatus(examStatus));
    } else if (!holdStepAfterGeneration.current) {
      setCurrentStep(getStepForStatus(examStatus));
    }
    wasActive.current = true;
  }, [examStatus, isActive]);

  useEffect(() => {
    if (examStatus === 'corrected' || examStatus === 'exported') {
      setCorrectionDone(true);
      setCorrectionSteps(
        createCorrectionSteps().map((step) => ({
          ...step,
          status: 'done' as const,
          detail: 'Terminé',
        })),
      );
    }
  }, [examStatus]);

  useEffect(
    () => () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    },
    [previewUrl],
  );

  useEffect(() => {
    if (
      !uploadingScans ||
      !bulkExecution?.executionId ||
      !['active', 'partial_failed'].includes(bulkExecution.status)
    ) {
      return;
    }

    const refreshExecution = async () => {
      try {
        const response = await scanApi.bulkExecution(
          examId,
          bulkExecution.executionId,
        );
        const execution = response?.execution || response?.data?.execution;
        if (execution) {
          setBulkExecution(execution);
          const processedCount = Number(execution.summary?.processedFiles);
          if (Number.isFinite(processedCount)) {
            setUploadProcessedCount(processedCount);
            setUploadAttemptedCount((current) =>
              Math.max(current, Math.min(uploadTotalCount, processedCount)),
            );
          }
        }
      } catch {
        // The batch response remains the source of truth if a poll fails.
      }
    };

    const timer = window.setInterval(() => void refreshExecution(), 1800);
    return () => window.clearInterval(timer);
  }, [
    uploadingScans,
    bulkExecution?.executionId,
    bulkExecution?.status,
    examId,
  ]);

  // ─── Step 1: Generate Copies ────────────────────────────────────────────────
  const handleGenerateCopies = async () => {
    holdStepAfterGeneration.current = false;
    setGenerating(true);
    setGenSteps([
      { key: 'init', label: 'Initialisation du projet d’évaluation', status: 'process' },
      { key: 'prepare', label: 'Compilation LaTeX & Calage', status: 'wait' },
      { key: 'print', label: 'Génération du PDF des épreuves', status: 'wait' },
    ]);

    try {
      // 1. Init
      await amcApi.init(examId, { copyMode: selectedCopyMode }, true);
      setGenSteps([
        {
          key: 'init',
          label: 'Initialisation du projet d’évaluation',
          status: 'finish',
        },
        {
          key: 'prepare',
          label: 'Compilation LaTeX & Calage',
          status: 'process',
        },
        {
          key: 'print',
          label: 'Génération du PDF des épreuves',
          status: 'wait',
        },
      ]);

      // 2. Prepare
      await amcApi.prepare(examId, true);
      setGenSteps([
        {
          key: 'init',
          label: 'Initialisation du projet d’évaluation',
          status: 'finish',
        },
        {
          key: 'prepare',
          label: 'Compilation LaTeX & Calage',
          status: 'finish',
        },
        {
          key: 'print',
          label: 'Génération du PDF des épreuves',
          status: 'process',
        },
      ]);

      // 3. Print
      await amcApi.print(examId, {}, true);
      setGenSteps([
        {
          key: 'init',
          label: 'Initialisation du projet d’évaluation',
          status: 'finish',
        },
        {
          key: 'prepare',
          label: 'Compilation LaTeX & Calage',
          status: 'finish',
        },
        {
          key: 'print',
          label: 'Génération du PDF des épreuves',
          status: 'finish',
        },
      ]);

      holdStepAfterGeneration.current = true;
      setCurrentStep(0);
      toast.success('Copies et corrigés générés avec succès !');
      refetchFiles();
      onUpdated?.();
    } catch (err: any) {
      toast.error(err?.message || 'Erreur lors de la génération des copies');
    } finally {
      setGenerating(false);
    }
  };

  // ─── Step 2: Upload Scans & Analyze ─────────────────────────────────────────
  const handleUploadScans = async () => {
    if (!scanFiles.length) return;

    const selectedFiles = [...scanFiles];
    const totalFiles = selectedFiles.length;
    const isBulkUpload = totalFiles > BULK_UPLOAD_THRESHOLD;
    const chunks = isBulkUpload
      ? Array.from(
          { length: Math.ceil(totalFiles / BULK_UPLOAD_BATCH_SIZE) },
          (_, index) =>
            selectedFiles.slice(
              index * BULK_UPLOAD_BATCH_SIZE,
              (index + 1) * BULK_UPLOAD_BATCH_SIZE,
            ),
        )
      : [selectedFiles];

    setUploadingScans(true);
    setUploadComplete(false);
    setUploadTotalCount(totalFiles);
    setUploadProcessedCount(0);
    setUploadAttemptedCount(0);
    setUploadBatchCurrent(0);
    setUploadBatchTotal(isBulkUpload ? chunks.length : 1);
    setUploadErrors([]);
    setBulkExecution(null);
    let failedCount = 0;

    try {
      if (!isBulkUpload) {
        await scanApi.upload(examId, selectedFiles);
        setUploadProcessedCount(totalFiles);
        setUploadAttemptedCount(totalFiles);
      } else {
        const startResponse = await scanApi.bulkStart(examId, {
          totalFiles,
          batchSize: BULK_UPLOAD_BATCH_SIZE,
          analyze: false,
        });
        let execution =
          startResponse?.execution || startResponse?.data?.execution;
        if (!execution?.executionId) {
          throw new Error(
            'Impossible de créer l’exécution de téléversement par lots.',
          );
        }
        setBulkExecution(execution);

        let processedCount = 0;
        const errors: Array<{
          batchIndex: number | null;
          message: string;
        }> = [];

        for (let batchIndex = 0; batchIndex < chunks.length; batchIndex++) {
          const batchFiles = chunks[batchIndex] ?? [];
          setUploadBatchCurrent(batchIndex + 1);

          try {
            const batchResponse = await scanApi.bulkUploadBatch(examId, {
              executionId: execution.executionId,
              batchIndex,
              totalBatches: chunks.length,
              analyze: false,
              files: batchFiles,
            });
            const updatedExecution =
              batchResponse?.execution || batchResponse?.data?.execution;
            if (updatedExecution) {
              execution = updatedExecution;
              setBulkExecution(updatedExecution);
            }

            const processedFromServer = Number(
              updatedExecution?.summary?.processedFiles,
            );
            processedCount = Number.isFinite(processedFromServer)
              ? Math.max(processedCount, processedFromServer)
              : processedCount + batchFiles.length;

            const batchStatus = updatedExecution?.batches?.find(
              (batch: any) => Number(batch.batchIndex) === batchIndex,
            );
            if (['failed', 'partial_failed'].includes(batchStatus?.status)) {
              errors.push({
                batchIndex,
                message:
                  batchStatus.error ||
                  `Le lot ${batchIndex + 1} contient des fichiers en échec.`,
              });
            }
          } catch (error: any) {
            errors.push({
              batchIndex,
              message:
                error?.data?.error ||
                error?.message ||
                `Échec du lot ${batchIndex + 1}.`,
            });
          }

          setUploadProcessedCount(processedCount);
          setUploadAttemptedCount(
            Math.min(totalFiles, (batchIndex + 1) * BULK_UPLOAD_BATCH_SIZE),
          );
          setUploadErrors([...errors]);
        }

        try {
          const finalResponse = await scanApi.bulkExecution(
            examId,
            execution.executionId,
          );
          const finalExecution =
            finalResponse?.execution || finalResponse?.data?.execution;
          if (finalExecution) {
            execution = finalExecution;
            setBulkExecution(finalExecution);
            const finalProcessedCount = Number(
              finalExecution.summary?.processedFiles,
            );
            if (Number.isFinite(finalProcessedCount)) {
              processedCount = finalProcessedCount;
              setUploadProcessedCount(finalProcessedCount);
            }
            for (const batch of finalExecution.batches || []) {
              if (
                ['failed', 'partial_failed'].includes(batch.status) &&
                !errors.some(
                  (item) => item.batchIndex === Number(batch.batchIndex),
                )
              ) {
                errors.push({
                  batchIndex: Number(batch.batchIndex),
                  message:
                    batch.error ||
                    `Le lot ${Number(batch.batchIndex) + 1} a échoué.`,
                });
              }
            }
          }
        } catch {
          // Keep the latest execution snapshot returned by the upload batches.
        }
        failedCount = errors.length;
        setUploadErrors(errors);
      }

      await refetchScans();
      setScanFiles([]);
      setUploadComplete(true);
      if (failedCount > 0) {
        toast.warning(
          `Téléversement terminé avec ${failedCount} lot(s) en erreur.`,
        );
      } else {
        toast.success(`${totalFiles} fichier(s) de scan téléversé(s) !`);
      }
    } catch (err: any) {
      const message =
        err?.data?.error || err?.message || "Erreur lors de l'upload des scans";
      setUploadErrors([{ batchIndex: null, message }]);
      toast.error(err?.message || "Erreur lors de l'upload des scans");
    } finally {
      setUploadingScans(false);
    }
  };

  const handleSelectScan = (file: File) => {
    setScanFiles((current) => [...current, file]);
    setUploadComplete(false);
    setUploadErrors([]);
    setBulkExecution(null);
    return false;
  };

  const handleRetryBulkBatch = async (batchIndex: number) => {
    const executionId = bulkExecution?.executionId;
    if (executionId == null) return;
    setRetryingBatchIndex(batchIndex);
    try {
      const response = await scanApi.bulkRetryBatch(
        examId,
        executionId,
        batchIndex,
      );
      const execution = response?.execution || response?.data?.execution;
      if (execution) setBulkExecution(execution);
      await refetchScans();
      const batch = execution?.batches?.find(
        (item: any) => Number(item.batchIndex) === batchIndex,
      );
      if (['failed', 'partial_failed'].includes(batch?.status)) {
        setUploadErrors((current) =>
          current.map((item) =>
            item.batchIndex === batchIndex
              ? {
                  ...item,
                  message:
                    batch.error ||
                    `Le lot ${batchIndex + 1} est toujours en échec.`,
                }
              : item,
          ),
        );
        toast.warning(`Le lot ${batchIndex + 1} reste en échec`);
      } else {
        setUploadErrors((current) =>
          current.filter((item) => item.batchIndex !== batchIndex),
        );
        toast.success(`Lot ${batchIndex + 1} relancé`);
      }
    } catch (error: any) {
      toast.error(
        error?.data?.error ||
          error?.message ||
          'Impossible de relancer ce lot.',
      );
    } finally {
      setRetryingBatchIndex(null);
    }
  };

  const handleDeleteScan = async (scanId: string | number) => {
    try {
      await scanApi.delete(scanId);
      toast.success('Scan supprimé');
      refetchScans();
    } catch (err: any) {
      toast.error(err?.message || 'Erreur lors de la suppression');
    }
  };

  const handleAnalyzeScans = async () => {
    setAnalyzing(true);
    try {
      await amcApi.analyse(examId, {}, true);
      toast.success('Analyse optique des copies terminée avec succès !');
      refetchScans();
      onUpdated?.();
      setCurrentStep(2);
    } catch (err: any) {
      toast.error(err?.message || "Erreur lors de l'analyse des copies");
    } finally {
      setAnalyzing(false);
    }
  };

  // ─── Step 3: sequential correction pipeline ─────────────────────────────────
  const updateCorrectionStep = (
    key: CorrectionStepKey,
    patch: Partial<CorrectionStepState>,
  ) => {
    setCorrectionSteps((steps) =>
      steps.map((step) => (step.key === key ? { ...step, ...patch } : step)),
    );
  };

  const resolveCorrectionJob = async (
    response: any,
    onProgress: (percent?: number) => void,
  ) => {
    const payload = response?.data ?? response ?? {};
    if (!payload.async || !payload.queueJobId) return payload;

    const jobId = payload.queueJobId;
    const startedAt = Date.now();
    const timeoutMs = 24 * 60 * 60 * 1000;

    while (Date.now() - startedAt <= timeoutMs) {
      const responseStatus: any = await amcApi.jobStatus(jobId);
      const status = responseStatus?.data ?? responseStatus ?? {};
      const queue = status.queue ?? {};
      const db = status.db ?? {};
      const state = queue.state ?? db.status ?? 'unknown';
      const progress = getJobProgress(queue.progress ?? db.progress);
      onProgress(progress);

      if (state === 'completed') {
        const result = queue.returnvalue ?? db.result ?? {};
        return { ...payload, ...result, asyncResolved: true, jobStatus: status };
      }
      if (state === 'failed') {
        throw new Error(
          queue.failedReason ?? db.error_text ?? 'Échec du traitement asynchrone.',
        );
      }

      await wait(2000);
    }

    throw new Error(`Délai dépassé pour le traitement ${jobId}.`);
  };

  const runCorrectionStep = (key: CorrectionStepKey) => {
    switch (key) {
      case 'analyse':
        return amcApi.analyse(examId);
      case 'note':
        return amcApi.note(examId);
      case 'associate':
        return amcApi.associate(examId);
      case 'annotate':
        return amcApi.annotate(examId);
      case 'exportOds':
        return amcApi.export(examId, 'ods');
      case 'exportCsv':
        return amcApi.export(examId, 'csv');
    }
  };

  const handleRunCorrection = async () => {
    if (correcting) return;

    setCorrecting(true);
    setCorrectionDone(false);
    setCorrectionError(null);
    setCorrectionSteps(createCorrectionSteps());
    let hasPartialResult = false;

    try {
      for (const step of CORRECTION_STEPS) {
        updateCorrectionStep(step.key, {
          status: 'running',
          percent: undefined,
          detail: 'En cours…',
        });

        try {
          await resolveCorrectionJob(await runCorrectionStep(step.key), (percent) => {
            updateCorrectionStep(step.key, {
              status: 'running',
              percent,
              detail: percent === undefined ? 'En cours…' : `${percent} %`,
            });
          });
          updateCorrectionStep(step.key, {
            status: 'done',
            percent: 100,
            detail: 'Terminé',
          });
        } catch (error: any) {
          const message = error?.message || 'Une erreur est survenue.';
          if (['associate', 'exportOds', 'exportCsv'].includes(step.key)) {
            hasPartialResult = true;
            updateCorrectionStep(step.key, {
              status: 'done',
              percent: undefined,
              detail: `Partiel · ${message}`,
            });
            continue;
          }

          updateCorrectionStep(step.key, {
            status: 'error',
            percent: undefined,
            detail: message,
          });
          setCorrectionError(message);
          toast.error(message);
          return;
        }
      }

      setCorrectionDone(true);
      await Promise.all([refetchFiles(), refetchScans()]);
      onUpdated?.();
      toast.success(
        hasPartialResult
          ? 'Correction terminée avec des résultats partiels.'
          : 'Correction terminée avec succès !',
      );
    } finally {
      setCorrecting(false);
    }
  };

  const handleOpenPreview = async (file: any) => {
    setPreviewFile(file);
    setPreviewUrl(null);
    if (!file.path?.toLowerCase().endsWith('.pdf')) return;

    setLoadingPreview(true);
    try {
      const response = await fetch(amcApi.downloadUrl(examId, file.path));
      if (!response.ok) throw new Error('Aperçu du PDF indisponible.');
      const blob = await response.blob();
      setPreviewUrl(URL.createObjectURL(blob));
    } catch (error: any) {
      toast.error(error?.message || 'Impossible de charger l’aperçu du PDF.');
      setPreviewFile(null);
    } finally {
      setLoadingPreview(false);
    }
  };

  const completedSteps = getCompletedSteps(examStatus);
  const featuredDocument = files.find(
    (file: any) => file.key === 'copies' && file.exists,
  );
  const supportingDocuments = ['exam', 'corrige']
    .map((key) => files.find((file: any) => file.key === key && file.exists))
    .filter(Boolean);

  const renderDocumentCard = (file: any, featured = false) => {
    const downloadUrl = amcApi.downloadUrl(examId, file.path);

    return (
      <article
        key={file.key}
        className={`flex min-h-0 flex-col overflow-hidden rounded-xl border bg-white shadow-sm transition-all hover:border-emerald-400 hover:shadow-md dark:bg-slate-900 ${
          featured
            ? 'h-full border-emerald-300 dark:border-emerald-800'
            : 'border-slate-200 dark:border-slate-700'
        }`}
      >
        <div
          className={`flex min-h-0 flex-1 items-center justify-center gap-3 bg-gradient-to-br from-slate-50 to-emerald-50/70 dark:from-slate-800 dark:to-emerald-950/30 ${
            featured ? 'px-4 py-3' : 'px-2 py-1.5'
          }`}
        >
          <span
            className={`flex shrink-0 items-center justify-center rounded-xl bg-white text-red-500 shadow-sm dark:bg-slate-900 ${
              featured ? 'h-12 w-12 text-2xl' : 'h-8 w-8 text-base'
            }`}
          >
            <FilePdfOutlined />
          </span>
          <div className="min-w-0">
            <span
              className={`block truncate font-bold text-slate-800 dark:text-slate-100 ${
                featured ? 'text-sm sm:text-base' : 'text-xs'
              }`}
            >
              {file.label}
            </span>
            <span className="text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
              Document PDF
            </span>
          </div>
          {featured && (
            <Tag color="success" className="!ms-auto !me-0 !shrink-0">
              Principal
            </Tag>
          )}
        </div>
        <div
          className={`flex shrink-0 items-center justify-end gap-1.5 border-t border-slate-100 dark:border-slate-800 ${
            featured ? 'px-2.5 py-2' : 'px-1.5 py-1'
          }`}
        >
          <Tooltip title="Agrandir l’aperçu">
            <Button
              size="small"
              icon={<EyeOutlined />}
              aria-label={`Agrandir l’aperçu de ${file.label}`}
              onClick={() => void handleOpenPreview(file)}
            >
              {featured ? 'Agrandir' : null}
            </Button>
          </Tooltip>
          <Tooltip title="Télécharger le document">
            <a
              href={downloadUrl}
              download={file.download}
              aria-label={`Télécharger ${file.label}`}
              className={`inline-flex items-center justify-center gap-1 rounded-md bg-emerald-600 text-xs font-medium text-white transition-colors hover:bg-emerald-700 ${
                featured ? 'h-6 px-2' : 'h-6 px-1.5'
              }`}
            >
              <DownloadOutlined />
              {featured ? 'Télécharger' : null}
            </a>
          </Tooltip>
        </div>
      </article>
    );
  };

  return (
    <div
      className="flex min-h-0 flex-col gap-3 overflow-hidden"
      style={{ height: 'calc(100dvh - 330px)' }}
    >
      <nav
        aria-label="Étapes du workflow d’évaluation"
        className="grid shrink-0 grid-cols-3 gap-2"
      >
        {WORKFLOW_STEPS.map((step, index) => {
          const isActive = currentStep === index;
          const isCompleted = completedSteps.has(index);

          return (
            <button
              key={step.title}
              type="button"
              aria-current={isActive ? 'step' : undefined}
              aria-pressed={isActive}
              onClick={() => {
                if (index !== 0) holdStepAfterGeneration.current = false;
                setCurrentStep(index);
              }}
              className={`group min-w-0 rounded-2xl border px-2.5 py-2 text-left transition-all duration-200 sm:px-3 sm:py-2.5 ${
                isActive
                  ? 'border-emerald-600 bg-emerald-600 text-white shadow-md shadow-emerald-900/10'
                  : isCompleted
                    ? 'border-emerald-200 bg-emerald-50/80 text-emerald-950 hover:border-emerald-400 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-100'
                    : 'border-slate-200 bg-white text-slate-600 hover:border-slate-400 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              <span className="flex min-w-0 items-center gap-2 sm:gap-3">
                <span
                  className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-sm transition-colors sm:h-9 sm:w-9 ${
                    isActive
                      ? 'bg-white/15 text-white'
                      : isCompleted
                        ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900 dark:text-emerald-300'
                        : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
                  }`}
                >
                  {isCompleted ? <CheckOutlined /> : step.icon}
                </span>
                <span className="min-w-0 flex-1">
                  <span
                    className={`block text-[11px] font-bold tracking-wide uppercase sm:text-xs ${
                      isActive
                        ? 'text-white/75'
                        : isCompleted
                          ? 'text-emerald-700/75 dark:text-emerald-300/75'
                          : 'text-slate-400 dark:text-slate-500'
                    }`}
                  >
                    Étape {index + 1}
                  </span>
                  <span className="block truncate text-xs font-semibold sm:text-sm">
                    {step.title}
                  </span>
                  <span
                    className={`mt-0.5 hidden text-[11px] md:block ${
                      isActive
                        ? 'text-white/80'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {step.description}
                  </span>
                </span>
                <Tag
                  bordered={false}
                  className={`!m-0 hidden !px-1.5 !text-[10px] md:inline-flex ${
                    isActive
                      ? '!bg-white/15 !text-white'
                      : isCompleted
                        ? '!bg-emerald-100 !text-emerald-700 dark:!bg-emerald-900 dark:!text-emerald-200'
                        : '!bg-slate-100 !text-slate-500 dark:!bg-slate-800 dark:!text-slate-400'
                  }`}
                >
                  {isActive
                    ? isCompleted
                      ? 'Terminée'
                      : 'En cours'
                    : isCompleted
                      ? 'Validée'
                      : 'À venir'}
                </Tag>
              </span>
            </button>
          );
        })}
      </nav>

      {currentStep === 0 && (
        <div className="grid min-h-0 flex-1 grid-cols-1 gap-3 overflow-hidden xl:grid-cols-[minmax(0,1.08fr)_minmax(300px,0.92fr)]">
          <section className="flex min-h-0 flex-col gap-3 overflow-y-auto rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
            <div>
              <Typography.Title level={5} className="!mb-1">
                Génération des copies d’examen
              </Typography.Title>
              <p className="m-0 text-xs text-slate-500">
                Choisissez le mode de diffusion puis lancez la compilation de l’épreuve.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <button
                type="button"
                aria-pressed={selectedCopyMode === 'named'}
                onClick={() => setSelectedCopyMode('named')}
                className={`rounded-xl border p-3 text-left transition-all duration-200 hover:-translate-y-0.5 hover:shadow-sm ${
                  selectedCopyMode === 'named'
                    ? 'border-emerald-500 bg-emerald-50/70 shadow-sm dark:bg-emerald-950/30'
                    : 'border-slate-200 hover:border-emerald-300 dark:border-slate-700'
                }`}
              >
                <span className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                    Copies nominatives
                  </span>
                  {selectedCopyMode === 'named' && (
                    <CheckOutlined className="text-emerald-600" />
                  )}
                </span>
                <span className="mt-1 block text-xs leading-relaxed text-slate-500">
                  Une copie personnalisée par candidat avec code-barres et
                  association automatique.
                </span>
              </button>

              <button
                type="button"
                aria-pressed={selectedCopyMode === 'anonymous'}
                onClick={() => setSelectedCopyMode('anonymous')}
                className={`rounded-xl border p-3 text-left transition-all duration-200 hover:-translate-y-0.5 hover:shadow-sm ${
                  selectedCopyMode === 'anonymous'
                    ? 'border-amber-500 bg-amber-50/70 shadow-sm dark:bg-amber-950/30'
                    : 'border-slate-200 hover:border-amber-300 dark:border-slate-700'
                }`}
              >
                <span className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                    Copies anonymes
                  </span>
                  {selectedCopyMode === 'anonymous' && (
                    <CheckOutlined className="text-amber-600" />
                  )}
                </span>
                <span className="mt-1 block text-xs leading-relaxed text-slate-500">
                  PDF générique à imprimer ; l’association candidat-copie se
                  fera après le scan.
                </span>
              </button>
            </div>

            <Alert
              type={selectedCopyMode === 'named' ? 'info' : 'warning'}
              showIcon
              className="!my-0"
              message={
                selectedCopyMode === 'named'
                  ? 'Vérifiez que la liste des candidats est importée avant la génération.'
                  : 'Les copies anonymes demandent une association après la notation.'
              }
            />

            <div className="flex flex-wrap items-center gap-3">
              <Button
                type="primary"
                size="large"
                icon={<PrinterOutlined />}
                loading={generating}
                onClick={handleGenerateCopies}
                className="shadow-sm transition-transform hover:-translate-y-0.5"
              >
                Générer les épreuves
              </Button>
              <Tag color={selectedCopyMode === 'named' ? 'success' : 'warning'}>
                {selectedCopyMode === 'named' ? 'Nominatives' : 'Anonymes'}
              </Tag>
            </div>

            {generating && (
              <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-700 dark:bg-slate-800/50">
                <Timeline
                  className="workflow-progress-timeline"
                  items={genSteps.map((step) => ({
                    color:
                      step.status === 'finish'
                        ? 'green'
                        : step.status === 'process'
                          ? 'blue'
                          : 'gray',
                    children: (
                      <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                        {step.label}
                      </span>
                    ),
                  }))}
                />
              </div>
            )}
          </section>

          <section className="flex min-h-0 flex-col overflow-hidden rounded-2xl border border-slate-200/80 bg-gradient-to-b from-slate-50 to-white p-4 shadow-sm dark:border-slate-800 dark:from-slate-900 dark:to-slate-950">
            <div className="mb-2 flex shrink-0 items-center justify-between gap-2">
              <div>
                <h3 className="m-0 text-sm font-bold text-slate-800 dark:text-slate-100">
                  Documents générés
                </h3>
                <p className="m-0 text-[11px] text-slate-500">
                  Prévisualiser, agrandir ou télécharger.
                </p>
              </div>
              <Tag color="success">
                {Number(Boolean(featuredDocument)) + supportingDocuments.length}
              </Tag>
            </div>
            <div className="grid min-h-0 flex-1 grid-rows-[minmax(0,1.1fr)_minmax(0,0.8fr)] gap-2 overflow-hidden">
              {featuredDocument ? (
                renderDocumentCard(featuredDocument, true)
              ) : (
                <div className="flex min-h-0 flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-white/60 px-3 text-center dark:border-slate-700 dark:bg-slate-900/60">
                  <FilePdfOutlined className="mb-1 text-xl text-slate-300 dark:text-slate-600" />
                  <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                    Copies personnalisées non disponibles
                  </span>
                </div>
              )}
              <div className="grid min-h-0 grid-cols-2 gap-2">
                {supportingDocuments.length ? (
                  supportingDocuments.map((file: any) =>
                    renderDocumentCard(file),
                  )
                ) : (
                  <div className="col-span-2 flex items-center justify-center rounded-xl border border-dashed border-slate-300 text-center text-[11px] text-slate-400 dark:border-slate-700">
                    Sujet vierge et corrigé non disponibles
                  </div>
                )}
              </div>
            </div>
          </section>
        </div>
      )}

      {currentStep === 1 && (
        <div className="grid min-h-0 flex-1 grid-cols-1 gap-3 overflow-hidden xl:grid-cols-[minmax(0,1.05fr)_minmax(320px,0.95fr)]">
          <section className="flex min-h-0 flex-col overflow-hidden rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
            <div className="mb-3 shrink-0">
              <Typography.Title level={5} className="!mb-1">
                Dépôt des scans
              </Typography.Title>
              <p className="m-0 text-xs text-slate-500">
                Ajoutez les feuilles numérisées : JPG, PNG, PDF ou TIFF.
              </p>
            </div>
            <Upload.Dragger
              className="workflow-scan-dragger min-h-[110px] flex-1 [&_.ant-upload-btn]:!flex [&_.ant-upload-btn]:!items-center [&_.ant-upload-btn]:!justify-center [&_.ant-upload-btn]:!p-4"
              multiple
              disabled={uploadingScans}
              showUploadList={false}
              accept=".jpg,.jpeg,.png,.pdf,.tif,.tiff"
              beforeUpload={handleSelectScan}
              fileList={scanFiles as any}
            >
              <div className="flex flex-col items-center justify-center py-2">
                <InboxOutlined className="text-3xl text-emerald-600" />
                <p className="mt-2 mb-1 text-sm font-semibold text-slate-700 dark:text-slate-200">
                  Glissez-déposez les scans ici
                </p>
                <p className="m-0 text-xs text-slate-400">
                  ou cliquez pour parcourir vos fichiers
                </p>
              </div>
            </Upload.Dragger>

            {scanFiles.length > 0 && (
              <div className="mt-2 flex shrink-0 items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50/70 px-3 py-2 dark:border-emerald-900 dark:bg-emerald-950/30">
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-emerald-800 dark:text-emerald-200">
                    {scanFiles.length} fichier(s) prêt(s)
                    <span className="ml-1 font-normal text-emerald-700/80 dark:text-emerald-300/80">
                      ·{' '}
                      {formatFileSize(
                        scanFiles.reduce((total, file) => total + file.size, 0),
                      )}
                    </span>
                  </div>
                  <div className="truncate text-[10px] text-slate-500">
                    {scanFiles
                      .slice(0, 2)
                      .map((file) => file.name)
                      .join(' · ')}
                    {scanFiles.length > 2
                      ? ` · +${scanFiles.length - 2} autres`
                      : ''}
                  </div>
                </div>
                <Button
                  size="small"
                  type="text"
                  disabled={uploadingScans}
                  onClick={() => {
                    setScanFiles([]);
                    setUploadComplete(false);
                    setUploadErrors([]);
                    setBulkExecution(null);
                  }}
                >
                  Vider
                </Button>
              </div>
            )}

            {scanFiles.length > 0 && (
              <Button
                type="primary"
                icon={<UploadOutlined />}
                loading={uploadingScans}
                onClick={handleUploadScans}
                className="mt-2 shrink-0"
              >
                {scanFiles.length > BULK_UPLOAD_THRESHOLD
                  ? `Envoyer ${scanFiles.length} scans par lots de ${BULK_UPLOAD_BATCH_SIZE}`
                  : `Téléverser ${scanFiles.length} fichier(s)`}
              </Button>
            )}

            {(uploadingScans || uploadComplete || uploadErrors.length > 0) && (
              <div className="mt-2 shrink-0 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-700 dark:bg-slate-800/60">
                <div className="mb-1 flex items-center justify-between gap-2 text-[11px]">
                  <span className="font-semibold text-slate-700 dark:text-slate-200">
                    {uploadingScans
                      ? uploadTotalCount > BULK_UPLOAD_THRESHOLD
                        ? `Lot ${uploadBatchCurrent || 1}/${uploadBatchTotal}`
                        : 'Téléversement en cours'
                      : uploadErrors.length
                        ? uploadComplete
                          ? 'Téléversement terminé avec erreurs'
                          : 'Échec du téléversement'
                        : 'Téléversement terminé'}
                  </span>
                  <span className="text-slate-500 tabular-nums">
                    {uploadProcessedCount}/{uploadTotalCount} reçus
                  </span>
                </div>
                <Progress
                  percent={
                    uploadTotalCount
                      ? Math.round(
                          (uploadAttemptedCount / uploadTotalCount) * 100,
                        )
                      : 0
                  }
                  size="small"
                  showInfo
                  status={
                    uploadErrors.length
                      ? 'exception'
                      : uploadingScans
                        ? 'active'
                        : 'success'
                  }
                />
                {uploadErrors.length > 0 && (
                  <div className="mt-1 space-y-1">
                    {uploadErrors.slice(0, 2).map((error, index) => (
                      <div
                        key={`${error.batchIndex ?? 'upload'}-${index}`}
                        className="flex items-center justify-between gap-2 text-[10px] text-red-600 dark:text-red-300"
                      >
                        <span className="min-w-0 truncate">
                          {error.batchIndex == null
                            ? 'Envoi'
                            : `Lot ${error.batchIndex + 1}`}
                          : {error.message}
                        </span>
                        {error.batchIndex != null &&
                          bulkExecution?.executionId && (
                            <Button
                              size="small"
                              type="link"
                              loading={retryingBatchIndex === error.batchIndex}
                              onClick={() =>
                                void handleRetryBulkBatch(error.batchIndex!)
                              }
                            >
                              Relancer
                            </Button>
                          )}
                      </div>
                    ))}
                    {uploadErrors.length > 2 && (
                      <span className="text-[10px] text-red-500">
                        +{uploadErrors.length - 2} autre(s) lot(s) en échec
                      </span>
                    )}
                  </div>
                )}
              </div>
            )}
          </section>

          <section className="flex min-h-0 flex-col overflow-hidden rounded-2xl border border-slate-200/80 bg-gradient-to-b from-slate-50 to-white p-4 shadow-sm dark:border-slate-800 dark:from-slate-900 dark:to-slate-950">
            <div className="mb-3 flex shrink-0 items-center justify-between gap-3">
              <div>
                <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Copies sur le serveur
                </span>
                <div className="text-2xl font-bold tracking-tight text-emerald-600">
                  {scans.length}
                  <span className="ml-1 text-sm font-medium text-slate-500">
                    scan(s)
                  </span>
                </div>
              </div>
              <Button
                type="primary"
                icon={<ScanOutlined />}
                loading={analyzing}
                disabled={scans.length === 0}
                onClick={handleAnalyzeScans}
              >
                Lancer l’analyse
              </Button>
            </div>
            <p className="mb-3 shrink-0 text-xs text-slate-500">
              L’analyse optique détecte les réponses cochées sur les copies.
            </p>
            <div className="min-h-0 flex-1 space-y-1.5 overflow-y-auto border-t border-slate-200 pt-3 dark:border-slate-800">
              {scans.length ? (
                scans.map((scan: any, index: number) => (
                  <div
                    key={scan.id || index}
                    className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs transition-colors hover:border-emerald-300 dark:border-slate-800 dark:bg-slate-900"
                  >
                    <span className="min-w-0 truncate font-mono text-slate-700 dark:text-slate-300">
                      {scan.filename || scan.name || `Scan #${index + 1}`}
                    </span>
                    <Space
                      orientation="horizontal"
                      size="small"
                      className="shrink-0"
                    >
                      <Tag
                        color={scan.status === 'analyzed' ? 'green' : 'orange'}
                      >
                        {scan.status === 'analyzed' ? 'Analysé' : 'En attente'}
                      </Tag>
                      <Popconfirm
                        title="Supprimer ce scan ?"
                        okText="Supprimer"
                        cancelText="Annuler"
                        okButtonProps={{ danger: true }}
                        onConfirm={() => handleDeleteScan(scan.id)}
                      >
                        <Button
                          type="text"
                          danger
                          size="small"
                          aria-label="Supprimer ce scan"
                          icon={<DeleteOutlined />}
                        />
                      </Popconfirm>
                    </Space>
                  </div>
                ))
              ) : (
                <div className="flex h-full items-center justify-center text-center text-xs text-slate-400">
                  Les scans téléversés apparaîtront ici.
                </div>
              )}
            </div>
          </section>
        </div>
      )}

      {currentStep === 2 && (
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-2xl border border-slate-200/80 bg-white p-3 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div
            className={`shrink-0 rounded-2xl border p-3 transition-colors sm:p-4 ${
              correctionDone
                ? 'border-emerald-200 bg-emerald-50/70 dark:border-emerald-900 dark:bg-emerald-950/30'
                : 'border-emerald-200 bg-gradient-to-r from-emerald-50 via-white to-teal-50 dark:border-emerald-900 dark:from-emerald-950/40 dark:via-slate-900 dark:to-teal-950/30'
            }`}
          >
            <div className="mx-auto max-w-2xl text-center">
              <h3 className="m-0 text-base font-bold text-slate-900 dark:text-slate-50 sm:text-lg">
                {correctionDone ? 'Correction terminée' : 'Correction automatique'}
              </h3>
              <p className="mx-auto mb-3 mt-1 max-w-xl text-xs text-slate-600 dark:text-slate-300 sm:text-sm">
                {correctionDone
                  ? 'Les résultats sont prêts au téléchargement.'
                  : 'Lancez le traitement complet : analyse, notation, association, annotation et exports.'}
              </p>
              <Button
                type="primary"
                size="large"
                icon={correctionDone ? <CheckOutlined /> : <FileDoneOutlined />}
                loading={correcting}
                disabled={correcting || correctionDone}
                onClick={handleRunCorrection}
                className="!h-12 !min-w-64 !px-8 !text-base !font-semibold !shadow-lg !shadow-emerald-700/20"
              >
                {correcting
                  ? 'Correction en cours…'
                  : correctionDone
                    ? 'Correction terminée'
                    : correctionError
                      ? 'Réessayer la correction'
                      : 'Lancer la correction'}
              </Button>
            </div>
          </div>

          {correctionError && (
            <Alert
              type="error"
              showIcon
              message="La correction a été interrompue"
              description={correctionError}
              className="mt-2 shrink-0"
            />
          )}

          {(correcting || correctionDone || correctionError) && (
            <ol className="m-0 mt-2 grid min-h-0 flex-1 list-none grid-rows-6 gap-1 p-0">
              {correctionSteps.map((step, index) => {
                const statusStyle =
                  step.status === 'done'
                    ? 'border-emerald-200 bg-emerald-50/50 dark:border-emerald-900 dark:bg-emerald-950/20'
                    : step.status === 'running'
                      ? 'border-blue-200 bg-blue-50/60 dark:border-blue-900 dark:bg-blue-950/20'
                      : step.status === 'error'
                        ? 'border-red-200 bg-red-50/60 dark:border-red-900 dark:bg-red-950/20'
                        : 'border-slate-100 bg-slate-50/50 dark:border-slate-800 dark:bg-slate-950/20';
                const statusText =
                  step.status === 'done'
                    ? step.detail?.startsWith('Partiel')
                      ? 'Partiel'
                      : 'Terminé'
                    : step.status === 'running'
                      ? step.detail || 'En cours…'
                      : step.status === 'error'
                        ? 'Erreur'
                        : 'En attente';

                return (
                  <li
                    key={step.key}
                    className={`flex min-h-0 items-center gap-2 rounded-lg border px-2 py-1 ${statusStyle}`}
                  >
                    <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-white text-[10px] font-semibold text-slate-500 dark:bg-slate-900">
                      {index + 1}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-xs font-medium text-slate-800 dark:text-slate-100">
                          {step.label}
                        </span>
                        <span
                          className={`shrink-0 text-[10px] font-semibold ${
                            step.status === 'done'
                              ? 'text-emerald-700 dark:text-emerald-300'
                              : step.status === 'running'
                                ? 'text-blue-700 dark:text-blue-300'
                                : step.status === 'error'
                                  ? 'text-red-700 dark:text-red-300'
                                  : 'text-slate-400'
                          }`}
                        >
                          {statusText}
                        </span>
                      </div>
                      {step.status === 'running' && (
                        <Progress
                          percent={step.percent ?? 0}
                          showInfo={false}
                          size="small"
                          status="active"
                          className="!mb-0 !mt-0.5 !leading-none"
                        />
                      )}
                      {step.status === 'error' && step.detail && (
                        <p className="m-0 truncate text-[10px] text-red-600 dark:text-red-300">
                          {step.detail}
                        </p>
                      )}
                      {step.status === 'done' && step.detail?.startsWith('Partiel') && (
                        <p className="m-0 truncate text-[10px] text-amber-700 dark:text-amber-300">
                          {step.detail}
                        </p>
                      )}
                    </div>
                  </li>
                );
              })}
            </ol>
          )}

          {correctionDone && (
            <section className="mt-2 shrink-0 rounded-xl border border-emerald-200 bg-emerald-50/60 p-2.5 dark:border-emerald-900 dark:bg-emerald-950/20">
              <div className="mb-2 flex items-center gap-2 text-xs font-semibold text-emerald-900 dark:text-emerald-200">
                <CheckCircleOutlined />
                Résultats disponibles
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                <a
                  href={amcApi.downloadUrl(examId, 'annotated/all_corrected.pdf')}
                  download="copies_corrigees.pdf"
                  className="inline-flex min-h-9 items-center justify-center gap-2 rounded-lg bg-white px-2.5 py-2 text-xs font-semibold text-red-700 shadow-sm ring-1 ring-slate-200 transition hover:-translate-y-0.5 hover:shadow-md dark:bg-slate-900 dark:text-red-300 dark:ring-slate-700"
                >
                  <FilePdfOutlined />
                  Copies annotées (PDF)
                  <DownloadOutlined />
                </a>
                <a
                  href={amcApi.downloadUrl(examId, 'export/results.ods')}
                  download="resultats.ods"
                  className="inline-flex min-h-9 items-center justify-center gap-2 rounded-lg bg-white px-2.5 py-2 text-xs font-semibold text-emerald-700 shadow-sm ring-1 ring-slate-200 transition hover:-translate-y-0.5 hover:shadow-md dark:bg-slate-900 dark:text-emerald-300 dark:ring-slate-700"
                >
                  <FileTextOutlined />
                  Résultats ODS
                  <DownloadOutlined />
                </a>
                <a
                  href={amcApi.downloadUrl(examId, 'export/results.csv')}
                  download="resultats.csv"
                  className="inline-flex min-h-9 items-center justify-center gap-2 rounded-lg bg-white px-2.5 py-2 text-xs font-semibold text-blue-700 shadow-sm ring-1 ring-slate-200 transition hover:-translate-y-0.5 hover:shadow-md dark:bg-slate-900 dark:text-blue-300 dark:ring-slate-700"
                >
                  <FileTextOutlined />
                  Résultats CSV
                  <DownloadOutlined />
                </a>
              </div>
            </section>
          )}
        </div>
      )}

      <div className="flex shrink-0 items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white px-3 py-2 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="min-w-0">
          <span className="block text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
            Étape {currentStep + 1} sur {WORKFLOW_STEPS.length}
          </span>
          <span className="block truncate text-xs font-semibold text-slate-700 dark:text-slate-200">
            {WORKFLOW_STEPS[currentStep]?.title || 'Workflow d’évaluation'}
          </span>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <Button
            icon={<LeftOutlined />}
            disabled={currentStep === 0}
            onClick={() => setCurrentStep((step) => Math.max(0, step - 1))}
          >
            Étape précédente
          </Button>
          <Button
            type="primary"
            disabled={currentStep === WORKFLOW_STEPS.length - 1}
            onClick={() => {
              holdStepAfterGeneration.current = false;
              setCurrentStep((step) =>
                Math.min(WORKFLOW_STEPS.length - 1, step + 1),
              );
            }}
          >
            Étape suivante
            <RightOutlined />
          </Button>
        </div>
      </div>
      <Modal
        open={Boolean(previewFile)}
        title={previewFile?.label || 'Aperçu du fichier'}
        onCancel={() => {
          setPreviewFile(null);
          setPreviewUrl(null);
        }}
        footer={
          previewFile ? (
            <a
              href={amcApi.downloadUrl(examId, previewFile.path)}
              download={previewFile.download}
              className="inline-flex h-8 items-center gap-2 rounded-md bg-emerald-600 px-3 text-xs font-medium text-white transition-colors hover:bg-emerald-700"
            >
              <DownloadOutlined />
              Télécharger
            </a>
          ) : null
        }
        width="min(1100px, 94vw)"
        styles={{ body: { padding: 12 } }}
        destroyOnHidden
      >
        {previewFile?.path?.toLowerCase().endsWith('.pdf') ? (
          loadingPreview ? (
            <div className="flex h-[72vh] items-center justify-center rounded-lg bg-slate-50 dark:bg-slate-900">
              <Spin tip="Chargement de l’aperçu…" />
            </div>
          ) : previewUrl ? (
            <iframe
              title={`Aperçu : ${previewFile.label}`}
              src={`${previewUrl}#toolbar=1&navpanes=0`}
              className="h-[72vh] w-full rounded-lg border border-slate-200 bg-slate-100 dark:border-slate-700 dark:bg-slate-900"
            />
          ) : null
        ) : (
          <div className="flex h-[40vh] flex-col items-center justify-center rounded-xl bg-slate-50 text-center dark:bg-slate-900">
            <FileTextOutlined className="mb-3 text-4xl text-emerald-600" />
            <p className="m-0 font-semibold text-slate-800 dark:text-slate-100">
              Aperçu intégré indisponible pour ce format
            </p>
            <p className="mt-1 mb-0 text-xs text-slate-500">
              Téléchargez le fichier pour l’ouvrir dans une application
              compatible.
            </p>
          </div>
        )}
      </Modal>
    </div>
  );
}
