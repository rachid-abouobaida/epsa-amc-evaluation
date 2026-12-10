'use client';

import { useMemo, useState } from 'react';
import {
  Alert,
  Button,
  Card,
  Empty,
  Input,
  Modal,
  Progress,
  Select,
  Space,
  Spin,
  Table,
  Tabs,
  Tag,
  Typography,
  Upload,
} from 'antd';
import type { TableColumnsType, UploadFile } from 'antd';
import {
  BarChartOutlined,
  CheckCircleOutlined,
  CloseCircleOutlined,
  DownloadOutlined,
  EyeOutlined,
  FileExclamationOutlined,
  FileDoneOutlined,
  FileSearchOutlined,
  FullscreenExitOutlined,
  FullscreenOutlined,
  InboxOutlined,
  ReloadOutlined,
  SearchOutlined,
  QuestionCircleOutlined,
  TrophyOutlined,
  UploadOutlined,
  WarningOutlined,
} from '@ant-design/icons';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip as ChartTooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import { PdfViewerModal } from '@/components/shared/pdf-viewer-modal';
import { resultApi } from '@/libs/api/evalia-api';

interface ResultsPanelProps {
  examId: string | number;
}

interface CopyPageDiagnostics {
  status?: string;
  missing_pages?: number[];
  unexpected_pages?: number[];
  suspect_pages?: Array<number | { page?: number | string; mse?: number }>;
}

interface ScoreRow {
  id?: string | number;
  rank?: number;
  last_name?: string | null;
  first_name?: string | null;
  matricule?: string | null;
  student_matricule?: string | null;
  copy_number?: number | string | null;
  copy_subnumber?: number | string | null;
  total_score?: number | null;
  max_score?: number | null;
  score_20?: number | null;
  pct?: number | null;
  copy_page_diagnostics?: CopyPageDiagnostics | null;
  annotated_file?: string | null;
  annotated_pdf?: string | null;
  label?: string;
  mean_score_20?: number;
  variance_ratio?: number;
  tags?: string[];
}

function toNum(value: unknown, fallback: number | null = null): number | null {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

function mean(values: number[]): number | null {
  if (!values.length) return null;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function median(values: number[]): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  if (sorted.length % 2) return sorted[middle] ?? null;
  const lower = sorted[middle - 1];
  const upper = sorted[middle];
  return lower === undefined || upper === undefined
    ? null
    : (lower + upper) / 2;
}

function populationStdDev(values: number[]): number | null {
  if (!values.length) return null;
  const average = mean(values);
  if (average === null) return null;
  const variance =
    values.reduce((sum, value) => sum + (value - average) ** 2, 0) /
    values.length;
  return Math.sqrt(variance);
}

function formatScore(value: unknown): string {
  const number = toNum(value);
  return number === null ? '—' : number.toFixed(2);
}

function formatPercent(value: unknown): string {
  const number = toNum(value);
  return number === null ? '—' : `${number.toFixed(1)}%`;
}

function normalizeSearch(value: unknown): string {
  return String(value ?? '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();
}

function enrichRows(rows: ScoreRow[] = []): ScoreRow[] {
  return rows.map((row) => {
    const total = toNum(row.total_score, 0) ?? 0;
    const max = toNum(row.max_score, 0) ?? 0;
    const score20 = max > 0 ? (total / max) * 20 : total;
    return {
      ...row,
      total_score: total,
      max_score: max,
      score_20: toNum(row.score_20, score20),
      pct: toNum(row.pct, max > 0 ? (total / max) * 100 : 0),
      matricule: row.matricule || row.student_matricule || null,
    };
  });
}

function histogramFor(scores: number[]) {
  const bins = Array.from({ length: 10 }, (_, index) => ({
    from: index * 2,
    to: (index + 1) * 2,
    label: `${index * 2}-${(index + 1) * 2}`,
    count: 0,
  }));
  scores.forEach((score) => {
    const bounded = Math.max(0, Math.min(20, score));
    const index = bounded === 20 ? 9 : Math.floor(bounded / 2);
    if (bins[index]) bins[index].count += 1;
  });
  return bins;
}

function candidateName(row: ScoreRow): string {
  const name = [row?.last_name, row?.first_name]
    .filter(Boolean)
    .join(' ')
    .trim();
  if (name) return name;
  if (row?.matricule || row?.student_matricule) {
    return row.matricule || row.student_matricule || 'Candidat inconnu';
  }
  const copyNumber = toNum(row?.copy_number);
  return copyNumber === null ? 'Candidat inconnu' : `Copie ${copyNumber}`;
}

function diagnostic(row: ScoreRow) {
  return row?.copy_page_diagnostics || null;
}

function missingPages(row: ScoreRow | null) {
  return diagnostic(row || {})?.missing_pages || [];
}

function formatPageList(pages: unknown[] = []) {
  return pages.join(', ');
}

function formatSuspectPages(
  pages: Array<number | { page?: number | string; mse?: number }> = [],
) {
  return pages
    .map((page) => {
      if (typeof page === 'number') return String(page);
      const mse = toNum(page?.mse);
      return mse === null
        ? String(page?.page ?? '')
        : `${page.page} (EQM ${mse.toFixed(1)})`;
    })
    .filter(Boolean)
    .join(', ');
}

function buildFallbackAnalytics(rows: ScoreRow[], passScore: number) {
  const enriched = enrichRows(rows);
  const scores = enriched
    .map((row) => toNum(row.score_20))
    .filter((score): score is number => score !== null);
  const sorted = [...enriched].sort(
    (a, b) => (toNum(b.score_20, 0) ?? 0) - (toNum(a.score_20, 0) ?? 0),
  );
  return {
    results: enriched,
    global_stats: {
      count: enriched.length,
      average: mean(scores),
      median: median(scores),
      stddev: populationStdDev(scores),
      min: scores.length ? Math.min(...scores) : null,
      max: scores.length ? Math.max(...scores) : null,
      pass_score: passScore,
      pass_rate: scores.length
        ? (scores.filter((score) => score >= passScore).length /
            scores.length) *
          100
        : null,
      distribution: histogramFor(scores),
    },
    ranking: sorted.map((row, index) => ({ rank: index + 1, ...row })),
    question_stats: [],
    question_stats_source: 'unavailable',
    question_stats_reason: 'Statistiques détaillées indisponibles.',
  };
}

export function ResultsPanel({ examId }: ResultsPanelProps) {
  const [search, setSearch] = useState('');
  const [passScore, setPassScore] = useState(10);
  const [activeView, setActiveView] = useState('overview');
  const [missingModalOpen, setMissingModalOpen] = useState(false);
  const [modalFullscreen, setModalFullscreen] = useState(false);
  const [selectedRow, setSelectedRow] = useState<ScoreRow | null>(null);
  const [missingPageNumber, setMissingPageNumber] = useState<number | null>(
    null,
  );
  const [missingPageFile, setMissingPageFile] = useState<File | null>(null);
  const [reloadingPage, setReloadingPage] = useState(false);
  const [reloadError, setReloadError] = useState('');
  const [reloadNotice, setReloadNotice] = useState('');
  const [pdfViewer, setPdfViewer] = useState<{
    title: string;
    url: string;
    downloadName: string;
  } | null>(null);

  const {
    data: resultList = [],
    isLoading: loadingResults,
    refetch: refetchResults,
  } = useQuery({
    queryKey: ['results', examId],
    queryFn: () => resultApi.list(examId),
  });
  const {
    data: analytics,
    isLoading: loadingAnalytics,
    refetch: refetchAnalytics,
  } = useQuery({
    queryKey: ['analytics', examId, passScore],
    queryFn: () => resultApi.analytics(examId, passScore).catch(() => null),
  });

  const fallback = useMemo(
    () => buildFallbackAnalytics(resultList, passScore),
    [resultList, passScore],
  );
  const analyticsData = analytics || fallback;
  const rows = useMemo(
    () =>
      enrichRows(
        analyticsData.results?.length ? analyticsData.results : resultList,
      ),
    [analyticsData.results, resultList],
  );
  const globalStats = analyticsData.global_stats || fallback.global_stats;
  const apiRanking: ScoreRow[] = Array.isArray(analyticsData.ranking)
    ? analyticsData.ranking
    : fallback.ranking;
  const ranking = useMemo<ScoreRow[]>(
    () =>
      apiRanking.map((row: ScoreRow, index: number) => ({
        ...row,
        rank: toNum(row.rank, index + 1) ?? index + 1,
        matricule: row.matricule || row.student_matricule || null,
        score_20: toNum(row.score_20, 0),
        pct: toNum(row.pct, 0),
      })),
    [apiRanking],
  );
  const questionStats: ScoreRow[] = analyticsData.question_stats || [];
  const questionStatsSource =
    analyticsData.question_stats_source || 'unavailable';
  const questionStatsReason = analyticsData.question_stats_reason || null;
  const distribution =
    globalStats.distribution || fallback.global_stats.distribution;
  const missingPageCount = useMemo(() => {
    const available = rows.filter(
      (row) => diagnostic(row)?.status !== 'unavailable',
    );
    if (!available.length) return null;
    return available.reduce((sum, row) => sum + missingPages(row).length, 0);
  }, [rows]);
  const filteredResults = useMemo(() => {
    const query = normalizeSearch(search);
    if (!query) return rows;
    return rows.filter((row) =>
      normalizeSearch(
        [row.last_name, row.first_name, row.matricule, row.student_matricule]
          .filter(Boolean)
          .join(' '),
      ).includes(query),
    );
  }, [rows, search]);

  const openReloadDialog = (row: ScoreRow, page?: number) => {
    setSelectedRow(row);
    setMissingPageNumber(page || missingPages(row)[0] || null);
    setMissingPageFile(null);
    setReloadError('');
    setModalFullscreen(false);
    setMissingModalOpen(true);
  };

  const handleReloadSubmit = async () => {
    if (!selectedRow || !missingPageFile || missingPageNumber === null) {
      setReloadError(
        'Sélectionnez la page à recharger et son fichier numérisé.',
      );
      return;
    }
    const copyNumber = toNum(selectedRow.copy_number);
    if (copyNumber === null) {
      setReloadError('Le numéro de copie est absent des résultats.');
      return;
    }

    setReloadingPage(true);
    setReloadError('');
    setReloadNotice('');
    try {
      await resultApi.reloadMissingPage(examId, {
        copyNumber,
        copySubnumber: toNum(selectedRow.copy_subnumber, 0) ?? 0,
        pageNumber: missingPageNumber,
        matricule:
          selectedRow.matricule || selectedRow.student_matricule || undefined,
        file: missingPageFile,
      });
      setMissingModalOpen(false);
      setReloadNotice(
        `Page ${missingPageNumber} rechargée et correction relancée pour ${candidateName(selectedRow)}.`,
      );
      toast.success('Page rechargée et correction relancée.');
      await Promise.all([refetchResults(), refetchAnalytics()]);
    } catch (error: unknown) {
      const details =
        error && typeof error === 'object'
          ? (error as {
              data?: { error?: string };
              response?: { data?: { error?: string } };
              message?: string;
            })
          : {};
      const message =
        details.data?.error ||
        details.response?.data?.error ||
        details.message ||
        'Erreur pendant le rechargement.';
      setReloadError(message);
      toast.error(message);
    } finally {
      setReloadingPage(false);
    }
  };

  const rankColumns: TableColumnsType<ScoreRow> = [
    {
      title: '#',
      dataIndex: 'rank',
      key: 'rank',
      width: 68,
      sorter: (a, b) => (a.rank || 0) - (b.rank || 0),
      render: (rank: number) => (
        <Tag color={rank === 1 ? 'gold' : rank <= 3 ? 'blue' : 'default'}>
          #{rank}
        </Tag>
      ),
    },
    {
      title: 'Candidat',
      key: 'candidate',
      sorter: (a, b) => candidateName(a).localeCompare(candidateName(b)),
      render: (_, row) => (
        <span className="font-medium">{candidateName(row)}</span>
      ),
    },
    {
      title: 'Num d’ordre',
      key: 'matricule',
      width: 140,
      sorter: (a, b) =>
        String(a.matricule || a.student_matricule || '').localeCompare(
          String(b.matricule || b.student_matricule || ''),
        ),
      render: (_, row) => (
        <span className="font-mono text-xs">
          {row.matricule || row.student_matricule || '—'}
        </span>
      ),
    },
    {
      title: 'Note / 20',
      dataIndex: 'score_20',
      key: 'score_20',
      width: 120,
      sorter: (a, b) => (a.score_20 || 0) - (b.score_20 || 0),
      render: (score: number) => (
        <strong className="text-emerald-700 dark:text-emerald-400">
          {formatScore(score)}/20
        </strong>
      ),
    },
    {
      title: 'Progression',
      dataIndex: 'pct',
      key: 'pct',
      width: 160,
      render: (percent: number) => (
        <Progress
          percent={Math.max(0, Math.min(100, Math.round(percent || 0)))}
          size="small"
          strokeColor={
            percent >= 80 ? '#15803d' : percent >= 50 ? '#d97706' : '#dc2626'
          }
        />
      ),
    },
  ];

  const resultColumns: TableColumnsType<ScoreRow> = [
    {
      title: 'Candidat',
      key: 'candidate',
      sorter: (a, b) => candidateName(a).localeCompare(candidateName(b)),
      render: (_, row) => (
        <div className="min-w-36">
          <span className="block font-medium">{candidateName(row)}</span>
          <span className="font-mono text-[11px] text-slate-500">
            {row.matricule ||
              row.student_matricule ||
              `Copie #${row.copy_number ?? '—'}`}
          </span>
        </div>
      ),
    },
    {
      title: 'Copie',
      dataIndex: 'copy_number',
      key: 'copy_number',
      width: 85,
      sorter: (a, b) =>
        (toNum(a.copy_number, 0) ?? 0) - (toNum(b.copy_number, 0) ?? 0),
    },
    {
      title: 'Score',
      key: 'total_score',
      width: 125,
      sorter: (a, b) => (a.total_score || 0) - (b.total_score || 0),
      render: (_, row) => (
        <span className="text-xs">
          <strong>{formatScore(row.total_score)}</strong> /{' '}
          {formatScore(row.max_score)}
        </span>
      ),
    },
    {
      title: 'Note / 20',
      dataIndex: 'score_20',
      key: 'score_20',
      width: 110,
      sorter: (a, b) => (a.score_20 || 0) - (b.score_20 || 0),
      render: (score: number) => (
        <strong className="text-emerald-700 dark:text-emerald-400">
          {formatScore(score)}/20
        </strong>
      ),
    },
    {
      title: 'Progression',
      dataIndex: 'pct',
      key: 'pct',
      width: 150,
      render: (percent: number) => (
        <Progress
          percent={Math.max(0, Math.min(100, Math.round(percent || 0)))}
          size="small"
          strokeColor={
            percent >= 80 ? '#15803d' : percent >= 50 ? '#d97706' : '#dc2626'
          }
        />
      ),
    },
    {
      title: 'Diagnostic de la copie',
      key: 'diagnostic',
      width: 330,
      render: (_, row) => {
        const info = diagnostic(row);
        const missing = info?.missing_pages || [];
        const suspect = info?.suspect_pages || [];
        const unexpected = info?.unexpected_pages || [];
        const status = info?.status || 'unavailable';

        if (status === 'ok') {
          return (
            <Tag color="success" icon={<CheckCircleOutlined />}>
              Copie complète
            </Tag>
          );
        }
        if (status !== 'warning') {
          return <Tag color="default">Diagnostic indisponible</Tag>;
        }

        return (
          <Space size={[4, 4]} wrap>
            {missing.length > 0 && (
              <Tag
                color="error"
                icon={<CloseCircleOutlined />}
                className="cursor-pointer"
                onClick={() => openReloadDialog(row, missing[0])}
              >
                {missing.length > 1 ? 'Pages absentes' : 'Page absente'} :{' '}
                {formatPageList(missing)}
              </Tag>
            )}
            {suspect.length > 0 && (
              <Tag color="warning" icon={<WarningOutlined />}>
                Pages douteuses : {formatSuspectPages(suspect)}
              </Tag>
            )}
            {unexpected.length > 0 && (
              <Tag color="volcano" icon={<QuestionCircleOutlined />}>
                Pages inattendues : {formatPageList(unexpected)}
              </Tag>
            )}
            {missing.length > 0 && (
              <Button
                size="small"
                type="link"
                danger
                icon={<UploadOutlined />}
                loading={
                  reloadingPage &&
                  Number(selectedRow?.copy_number) === Number(row.copy_number)
                }
                onClick={() => openReloadDialog(row)}
              >
                Recharger
              </Button>
            )}
          </Space>
        );
      },
    },
    {
      title: 'Copie corrigée',
      key: 'corrected_copy',
      width: 150,
      render: (_, row) => {
        const copyNumber = toNum(row.copy_number);
        const url = copyNumber
          ? resultApi.correctedCopyUrl(examId, copyNumber)
          : null;
        return url ? (
          <Button
            size="small"
            type="text"
            icon={<EyeOutlined />}
            onClick={() =>
              setPdfViewer({
                title: `Copie corrigée — ${row.last_name || ''} ${row.first_name || ''}`.trim(),
                url,
                downloadName: `copie_corrigee_${row.copy_number}.pdf`,
              })
            }
          >
            Visualiser
          </Button>
        ) : (
          <span className="text-xs text-slate-400">—</span>
        );
      },
    },
    {
      title: 'Copie annotée',
      key: 'annotated',
      width: 150,
      render: (_, row) => {
        const url = row.annotated_file || row.annotated_pdf;
        return url ? (
          <Button
            size="small"
            type="text"
            icon={<EyeOutlined />}
            onClick={() =>
              setPdfViewer({
                title: `Copie annotée — ${row.last_name || ''} ${row.first_name || ''}`.trim(),
                url,
                downloadName: `copie_annotee_${row.copy_number}.pdf`,
              })
            }
          >
            Visualiser
          </Button>
        ) : (
          <span className="text-xs text-slate-400">—</span>
        );
      },
    },
  ];

  const questionColumns: TableColumnsType<ScoreRow> = [
    {
      title: 'Question',
      dataIndex: 'label',
      key: 'label',
      sorter: (a, b) => String(a.label).localeCompare(String(b.label)),
      render: (label: string) => <strong>{label}</strong>,
    },
    {
      title: 'Moyenne /20',
      dataIndex: 'mean_score_20',
      key: 'mean_score_20',
      sorter: (a, b) => (a.mean_score_20 || 0) - (b.mean_score_20 || 0),
      render: (value: number) => `${formatScore(value)}/20`,
    },
    {
      title: 'Variance',
      dataIndex: 'variance_ratio',
      key: 'variance_ratio',
      sorter: (a, b) => (a.variance_ratio || 0) - (b.variance_ratio || 0),
      render: (value: number) => formatPercent((value || 0) * 100),
    },
    {
      title: 'Interprétation',
      dataIndex: 'tags',
      key: 'interpretation',
      render: (tags: string[] = []) => (
        <Space size={[4, 4]} wrap>
          {tags.map((tag) => {
            const labels: Record<string, string> = {
              easy: 'Question facile',
              hard: 'Question difficile',
              discriminant: 'Question discriminante',
              mal_posed: 'Question mal posée',
              neutral: 'Intermédiaire',
            };
            const colors: Record<string, string> = {
              easy: 'success',
              hard: 'error',
              discriminant: 'processing',
              mal_posed: 'volcano',
              neutral: 'default',
            };
            return (
              <Tag key={tag} color={colors[tag] || 'default'}>
                {labels[tag] || tag}
              </Tag>
            );
          })}
        </Space>
      ),
    },
  ];

  const scoresChartData = (
    (distribution || []) as Array<{
      label?: string;
      from?: number;
      to?: number;
      count?: number;
    }>
  ).map((bin) => ({
    range: bin.label ?? `${bin.from ?? 0}-${bin.to ?? 0}`,
    count: Number(bin.count) || 0,
  }));
  const questionChartData = questionStats.map((question: ScoreRow) => ({
    label: question.label,
    average: toNum(question.mean_score_20, 0),
    variance: (toNum(question.variance_ratio, 0) || 0) * 100,
  }));
  const loading = loadingResults || loadingAnalytics;
  const copyCount = toNum(globalStats.count, rows.length) ?? rows.length;

  const selectedMissingPageOptions = missingPages(selectedRow).map(
    (page: number) => ({
      value: page,
      label: `Page ${page}`,
    }),
  );
  const missingPagePreviewUrl =
    selectedRow && missingPageNumber !== null
      ? resultApi.missingPagePreviewUrl(examId, {
          copyNumber: selectedRow.copy_number ?? '',
          copySubnumber: toNum(selectedRow.copy_subnumber, 0) ?? 0,
          pageNumber: missingPageNumber,
        })
      : '';
  const canReloadPage =
    !!selectedRow &&
    !!missingPageFile &&
    Number.isInteger(missingPageNumber) &&
    !reloadingPage;

  const tabItems = [
    {
      key: 'overview',
      label: (
        <span className="flex items-center gap-2">
          <BarChartOutlined /> Synthèse
        </span>
      ),
      children: (
        <div className="grid h-full min-h-0 grid-cols-1 gap-3 xl:grid-cols-[minmax(0,1.6fr)_minmax(260px,0.8fr)]">
          <Card
            size="small"
            title="Distribution des notes (/20)"
            className="min-h-0 overflow-hidden"
            styles={{ body: { height: 'calc(100% - 40px)', minHeight: 0 } }}
          >
            {rows.length ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={scoresChartData}
                  margin={{ top: 8, right: 12, bottom: 4, left: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                  <XAxis dataKey="range" tick={{ fontSize: 11 }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                  <ChartTooltip />
                  <Bar
                    dataKey="count"
                    fill="#15803d"
                    radius={[4, 4, 0, 0]}
                    name="Candidats"
                  />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <Empty
                image={Empty.PRESENTED_IMAGE_SIMPLE}
                description="Aucune note disponible"
              />
            )}
          </Card>
          <Card
            size="small"
            title="Paramétrage & qualité des données"
            className="min-h-0"
          >
            <div className="space-y-3 text-xs">
              <div>
                <label
                  htmlFor="results-pass-score"
                  className="mb-1 block font-medium text-slate-600 dark:text-slate-300"
                >
                  Seuil de réussite (/20)
                </label>
                <Select
                  id="results-pass-score"
                  value={passScore}
                  onChange={setPassScore}
                  className="w-full"
                  options={[
                    { value: 10, label: '10/20 · Norme générale' },
                    { value: 12, label: '12/20 · Assez bien' },
                    { value: 14, label: '14/20 · Bien' },
                    { value: 8, label: '8/20 · Rattrapage' },
                  ]}
                />
              </div>
              <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-emerald-800 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-200">
                <strong>{formatPercent(globalStats.pass_rate)}</strong> des
                candidats ont obtenu au moins {passScore}/20.
              </div>
              <div className="flex items-center justify-between rounded-lg bg-slate-50 p-2 dark:bg-slate-800/60">
                <span>Questions analysées</span>
                <strong>{questionStats.length}</strong>
              </div>
              <Tag
                color={
                  questionStatsSource === 'amc_sqlite' ? 'success' : 'default'
                }
              >
                Analyse par question :{' '}
                {questionStatsSource === 'amc_sqlite'
                  ? 'disponible'
                  : 'à venir'}
              </Tag>
              {questionStatsSource !== 'amc_sqlite' && (
                <p className="m-0 text-slate-500">
                  {questionStatsReason === 'missing_project_dir'
                    ? 'Disponible après la compilation du projet d’évaluation.'
                    : 'Les statistiques détaillées par question ne sont pas encore disponibles.'}
                </p>
              )}
            </div>
          </Card>
        </div>
      ),
    },
    {
      key: 'ranking',
      label: (
        <span className="flex items-center gap-2">
          <TrophyOutlined /> Classement
        </span>
      ),
      children: (
        <Card
          size="small"
          title="Classement des candidats"
          className="h-full min-h-0 overflow-hidden"
        >
          <Table
            size="small"
            columns={rankColumns}
            dataSource={ranking}
            rowKey={(row) =>
              row.id ?? `${row.copy_number}-${row.copy_subnumber || 0}`
            }
            loading={loading}
            pagination={{ pageSize: 10, showSizeChanger: true, size: 'small' }}
            scroll={{ x: 720, y: 'calc(100dvh - 570px)' }}
          />
        </Card>
      ),
    },
    {
      key: 'results',
      label: (
        <span className="flex items-center gap-2">
          <FileSearchOutlined /> Résultats & copies
        </span>
      ),
      children: (
        <Card
          size="small"
          title="Résultats détaillés & diagnostic des copies"
          className="h-full min-h-0 overflow-hidden"
          extra={
            <Input
              placeholder="Nom, prénom ou num d’ordre"
              prefix={<SearchOutlined />}
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              allowClear
              size="small"
              className="w-64"
            />
          }
        >
          {reloadNotice && (
            <Alert
              type="success"
              showIcon
              closable
              onClose={() => setReloadNotice('')}
              message={reloadNotice}
              className="mb-2"
            />
          )}
          <Table
            size="small"
            columns={resultColumns}
            dataSource={filteredResults}
            rowKey={(row) =>
              row.id ?? `${row.copy_number}-${row.copy_subnumber || 0}`
            }
            loading={loading}
            pagination={{ pageSize: 10, showSizeChanger: true, size: 'small' }}
            scroll={{ x: 1420, y: 'calc(100dvh - 610px)' }}
          />
        </Card>
      ),
    },
    {
      key: 'questions',
      label: (
        <span className="flex items-center gap-2">
          <FileDoneOutlined /> Analyse des questions
        </span>
      ),
      children: (
        <Card
          size="small"
          title="Analyse des questions"
          className="h-full min-h-0 overflow-hidden"
        >
          {!questionStats.length ? (
            <Alert
              type="info"
              showIcon
              message="Les statistiques par question ne sont pas encore disponibles pour cet examen."
            />
          ) : (
            <div className="grid h-full min-h-0 grid-cols-1 gap-3 xl:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
              <div className="min-h-0 rounded-lg border border-slate-100 p-2 dark:border-slate-800">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart
                    data={questionChartData}
                    margin={{ top: 8, right: 8, bottom: 24, left: 0 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                    <XAxis dataKey="label" tick={{ fontSize: 10 }} />
                    <YAxis
                      yAxisId="average"
                      domain={[0, 20]}
                      tick={{ fontSize: 10 }}
                    />
                    <YAxis
                      yAxisId="variance"
                      orientation="right"
                      tick={{ fontSize: 10 }}
                    />
                    <ChartTooltip />
                    <Bar
                      yAxisId="average"
                      dataKey="average"
                      fill="#1976d2"
                      name="Moyenne /20"
                    />
                    <Line
                      yAxisId="variance"
                      dataKey="variance"
                      stroke="#e65100"
                      strokeWidth={2}
                      name="Variance (%)"
                    />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
              <Table
                size="small"
                columns={questionColumns}
                dataSource={questionStats}
                rowKey={(row) => row.label ?? row.id ?? 'question'}
                pagination={{ pageSize: 10, size: 'small' }}
                scroll={{ x: 500, y: 'calc(100dvh - 610px)' }}
              />
            </div>
          )}
        </Card>
      ),
    },
  ];

  const loadingPanel = loading && !rows.length;
  const noResults = !loading && !rows.length;
  const missingPreviewTitle =
    missingPageNumber === null
      ? 'Page attendue à rescanner'
      : `Page ${missingPageNumber} attendue à rescanner`;
  const selectedFileList: UploadFile[] = missingPageFile
    ? [{ uid: 'missing-page', name: missingPageFile.name, status: 'done' }]
    : [];

  return (
    <section
      className="flex min-h-0 flex-col gap-2 overflow-hidden"
      style={{ height: 'calc(100dvh - 300px)' }}
    >
      <header className="flex shrink-0 items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2">
          <BarChartOutlined className="text-lg text-emerald-600" />
          <Typography.Title
            level={4}
            className="!mb-0 truncate !text-base sm:!text-lg"
          >
            Résultats & Analyses de l’examen
          </Typography.Title>
        </div>
        <Button
          icon={<ReloadOutlined />}
          size="small"
          loading={loading}
          onClick={() =>
            void Promise.all([refetchResults(), refetchAnalytics()])
          }
        >
          Actualiser
        </Button>
      </header>

      <div className="grid shrink-0 grid-cols-2 gap-2 sm:grid-cols-4 xl:grid-cols-7">
        {[
          { label: 'Moyenne', value: `${formatScore(globalStats.average)}/20` },
          { label: 'Médiane', value: `${formatScore(globalStats.median)}/20` },
          { label: 'Écart-type', value: formatScore(globalStats.stddev) },
          {
            label: 'Min / Max',
            value: `${formatScore(globalStats.min)} / ${formatScore(globalStats.max)}`,
          },
          {
            label: 'Taux de réussite',
            value: formatPercent(globalStats.pass_rate),
          },
          { label: 'Copies notées', value: String(copyCount) },
          {
            label: 'Pages manquantes',
            value: missingPageCount === null ? '—' : String(missingPageCount),
            danger: true,
          },
        ].map((kpi) => (
          <div
            key={kpi.label}
            className={`min-w-0 rounded-xl border px-2.5 py-2 shadow-sm ${
              kpi.danger
                ? 'border-red-200 bg-red-50/70 dark:border-red-900 dark:bg-red-950/20'
                : 'border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900'
            }`}
          >
            <div className="truncate text-[10px] font-medium text-slate-500">
              {kpi.label}
            </div>
            <div
              className={`truncate text-sm font-bold ${kpi.danger ? 'text-red-700 dark:text-red-300' : 'text-slate-900 dark:text-slate-100'}`}
            >
              {kpi.value}
            </div>
          </div>
        ))}
      </div>

      {noResults ? (
        <Alert
          type="info"
          showIcon
          message="Aucun résultat disponible. Lancez les étapes Analyse → Notes → Association depuis l’onglet Workflow."
        />
      ) : loadingPanel ? (
        <div className="flex min-h-0 flex-1 items-center justify-center">
          <Spin tip="Chargement des résultats…" />
        </div>
      ) : (
        <div className="min-h-0 flex-1 overflow-hidden rounded-xl border border-slate-200 bg-white px-2 sm:px-3 dark:border-slate-800 dark:bg-slate-900">
          <Tabs
            activeKey={activeView}
            onChange={setActiveView}
            items={tabItems}
            className="results-tabs flex h-full min-h-0 flex-col [&_.ant-tabs-content]:h-full [&_.ant-tabs-content-holder]:min-h-0 [&_.ant-tabs-content-holder]:flex-1 [&_.ant-tabs-tabpane]:h-full"
            destroyOnHidden={false}
          />
        </div>
      )}

      <Modal
        open={missingModalOpen}
        title={
          <div className="flex items-center justify-between gap-2 pr-6">
            <span className="flex items-center gap-2">
              <FileExclamationOutlined className="text-red-600" /> Recharger une
              page manquante
            </span>
            <Button
              type="text"
              size="small"
              aria-label={
                modalFullscreen ? 'Quitter le plein écran' : 'Plein écran'
              }
              icon={
                modalFullscreen ? (
                  <FullscreenExitOutlined />
                ) : (
                  <FullscreenOutlined />
                )
              }
              onClick={() => setModalFullscreen((value) => !value)}
            />
          </div>
        }
        width={modalFullscreen ? '95vw' : 760}
        style={modalFullscreen ? { top: 12, maxWidth: 'none' } : undefined}
        styles={{
          body: { maxHeight: 'calc(100dvh - 220px)', overflowY: 'auto' },
        }}
        onCancel={() => !reloadingPage && setMissingModalOpen(false)}
        onOk={() => void handleReloadSubmit()}
        confirmLoading={reloadingPage}
        okButtonProps={{ disabled: !canReloadPage }}
        okText="Recharger et recorriger"
        cancelText="Annuler"
        destroyOnHidden
      >
        {selectedRow && (
          <div className="space-y-3 py-1">
            {reloadError && (
              <Alert type="error" showIcon message={reloadError} />
            )}
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs dark:border-slate-700 dark:bg-slate-800/60">
              <span className="block font-semibold">
                {candidateName(selectedRow)}
              </span>
              <span className="text-slate-500">
                Copie {selectedRow.copy_number}
                {(selectedRow.matricule || selectedRow.student_matricule) &&
                  ` · ${selectedRow.matricule || selectedRow.student_matricule}`}
              </span>
            </div>

            <div>
              <label
                htmlFor="missing-page-number"
                className="mb-1 block text-xs font-medium"
              >
                Page manquante
              </label>
              <Select
                id="missing-page-number"
                value={missingPageNumber}
                onChange={setMissingPageNumber}
                options={selectedMissingPageOptions}
                className="w-full"
                placeholder="Choisir une page signalée comme absente"
              />
            </div>

            {missingPagePreviewUrl && (
              <div className="overflow-hidden rounded-lg border border-slate-200 dark:border-slate-700">
                <div className="flex items-center justify-between gap-2 border-b border-slate-200 px-3 py-2 text-xs dark:border-slate-700">
                  <span className="flex items-center gap-2 font-medium">
                    <FileSearchOutlined className="text-red-600" />{' '}
                    {missingPreviewTitle}
                  </span>
                  <a
                    href={missingPagePreviewUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <Button size="small" type="text">
                      Ouvrir
                    </Button>
                  </a>
                </div>
                <iframe
                  key={missingPagePreviewUrl}
                  src={missingPagePreviewUrl}
                  title="Aperçu de la page manquante"
                  className={`w-full border-0 ${modalFullscreen ? 'h-[calc(100dvh-360px)]' : 'h-[min(45vh,420px)]'}`}
                />
              </div>
            )}

            <Upload.Dragger
              maxCount={1}
              accept=".pdf,.jpg,.jpeg,.png,.tif,.tiff"
              beforeUpload={(file) => {
                setMissingPageFile(file);
                setReloadError('');
                return false;
              }}
              onRemove={() => {
                setMissingPageFile(null);
                return true;
              }}
              fileList={selectedFileList}
              disabled={reloadingPage}
            >
              <InboxOutlined className="text-3xl text-emerald-600" />
              <p className="mt-1 mb-0 text-xs font-medium">
                {missingPageFile?.name ||
                  'Sélectionner le fichier de la page scannée'}
              </p>
              <p className="mb-0 text-[11px] text-slate-500">
                PDF, JPG, PNG, TIF ou TIFF
              </p>
            </Upload.Dragger>
          </div>
        )}
      </Modal>

      <PdfViewerModal
        open={Boolean(pdfViewer)}
        title={pdfViewer?.title}
        url={pdfViewer?.url}
        downloadUrl={pdfViewer?.url}
        downloadName={pdfViewer?.downloadName}
        onClose={() => setPdfViewer(null)}
      />
    </section>
  );
}
