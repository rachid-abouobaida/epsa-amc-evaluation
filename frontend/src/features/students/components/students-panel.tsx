'use client';

import { useMemo, useState } from 'react';
import {
  Button,
  Empty,
  Input,
  Popconfirm,
  Segmented,
  Select,
  Table,
  Upload,
} from 'antd';
import {
  CheckCircleFilled,
  CloseOutlined,
  DeleteOutlined,
  FilePdfOutlined,
  FileTextOutlined,
  InboxOutlined,
  KeyOutlined,
  SearchOutlined,
  SortAscendingOutlined,
  TeamOutlined,
  UsergroupAddOutlined,
} from '@ant-design/icons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { studentApi } from '@/libs/api/evalia-api';

interface StudentsPanelProps {
  examId: string | number;
}

/** Hauteur disponible pour le panneau (en-tête app + onglets examen déduits). */
const PANEL_HEIGHT = 'calc(100vh - 210px)';
/** Hauteur du corps de tableau (panneau − barre d'outils − en-tête − pagination). */
const TABLE_BODY_HEIGHT = 'calc(100vh - 390px)';

/** Champs renvoyés par l'API pour un CSV `nom,prenom,num_examen`. */
const lastName = (s: any) => s.last_name ?? s.nom ?? '';
const firstName = (s: any) => s.first_name ?? s.prenom ?? '';
const matricule = (s: any) => s.matricule ?? s.assoc_code ?? '';

function SectionLabel({
  step,
  children,
}: {
  step?: number;
  children: React.ReactNode;
}) {
  return (
    <div className="mb-2 flex items-center gap-2 text-[11px] font-semibold tracking-wider text-slate-500 uppercase dark:text-slate-400">
      {step !== undefined && (
        <span className="flex h-4 w-4 items-center justify-center rounded-full bg-emerald-600 text-[10px] text-white">
          {step}
        </span>
      )}
      {children}
    </div>
  );
}

export function StudentsPanel({ examId }: StudentsPanelProps) {
  const queryClient = useQueryClient();

  const [csvFile, setCsvFile] = useState<File | null>(null);
  const [csvHeaders, setCsvHeaders] = useState<string[]>([]);
  const [assocKey, setAssocKey] = useState<string>('');
  const [sortColumn, setSortColumn] = useState<string>('');
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('asc');
  const [uploading, setUploading] = useState(false);
  const [uploadResult, setUploadResult] = useState<any>(null);
  const [search, setSearch] = useState('');
  const [selectedRowKeys, setSelectedRowKeys] = useState<React.Key[]>([]);

  const { data: students = [], isLoading } = useQuery({
    queryKey: ['students', examId],
    queryFn: () => studentApi.list(examId),
  });

  const invalidate = () =>
    queryClient.invalidateQueries({ queryKey: ['students', examId] });

  const resetFile = () => {
    setCsvFile(null);
    setCsvHeaders([]);
  };

  // Lecture de l'en-tête CSV + détection automatique des colonnes
  const handleFileSelect = (file: File) => {
    setCsvFile(file);
    setUploadResult(null);
    const reader = new FileReader();
    reader.onload = (e) => {
      const text = e.target?.result as string;
      const firstLine = text?.split(/\r?\n/)[0];
      if (!firstLine) return;
      const delimiter = firstLine.includes(';') ? ';' : ',';
      const headers = firstLine
        .split(delimiter)
        .map((h) => h.trim().replace(/^["']|["']$/g, ''))
        .filter(Boolean);
      setCsvHeaders(headers);
      setAssocKey(
        headers.find((h) => /matricule|num_examen|num_ordre|numero_ordre|numéro_ordre|ordre|code|id|cne|cin|numero/i.test(h)) ||
          headers[0] ||
          '',
      );
      setSortColumn(
        headers.find((h) => /nom|name/i.test(h)) || headers[0] || '',
      );
    };
    reader.readAsText(file);
    return false;
  };

  const handleUpload = async () => {
    if (!csvFile) return;
    setUploading(true);
    try {
      const res = await studentApi.uploadCsv(
        examId,
        csvFile,
        assocKey,
        sortColumn,
        sortDirection,
      );
      setUploadResult(res);
      toast.success(
        `${res.inserted || 0} candidats importés (${res.skipped || 0} ignorés).`,
      );
      resetFile();
      invalidate();
    } catch (err: any) {
      toast.error(err?.message || "Erreur lors de l'import du fichier CSV");
    } finally {
      setUploading(false);
    }
  };

  const deleteSingle = async (id: string | number) => {
    try {
      await studentApi.delete(id);
      toast.success('Candidat supprimé');
      setSelectedRowKeys((keys) => keys.filter((k) => k !== id));
      invalidate();
    } catch (err: any) {
      toast.error(err?.message || 'Erreur lors de la suppression');
    }
  };

  const deleteMultiple = async () => {
    if (!selectedRowKeys.length) return;
    try {
      await studentApi.deleteMany(selectedRowKeys as any);
      toast.success(`${selectedRowKeys.length} candidat(s) supprimé(s)`);
      setSelectedRowKeys([]);
      invalidate();
    } catch (err: any) {
      toast.error(err?.message || 'Erreur lors de la suppression par lot');
    }
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return students;
    return students.filter((s: any) =>
      [lastName(s), firstName(s), matricule(s)].some((v) =>
        String(v).toLowerCase().includes(q),
      ),
    );
  }, [students, search]);

  const columns = useMemo(() => {
    const cols: any[] = [
      {
        title: 'N°',
        key: 'order',
        width: 64,
        align: 'center' as const,
        sorter: (a: any, b: any) =>
          (a.sort_order_index ?? a.id) - (b.sort_order_index ?? b.id),
        render: (_: any, r: any, i: number) => (
          <span className="text-xs text-slate-400 tabular-nums">
            {r.sort_order_index ?? i + 1}
          </span>
        ),
      },
      {
        title: 'Nom',
        key: 'last_name',
        ellipsis: true,
        sorter: (a: any, b: any) =>
          lastName(a).localeCompare(lastName(b), 'fr'),
        render: (_: any, r: any) => (
          <span className="font-semibold text-slate-800 dark:text-slate-100">
            {lastName(r) || '—'}
          </span>
        ),
      },
      {
        title: 'Prénom',
        key: 'first_name',
        ellipsis: true,
        sorter: (a: any, b: any) =>
          firstName(a).localeCompare(firstName(b), 'fr'),
        render: (_: any, r: any) => (
          <span className="text-slate-600 dark:text-slate-300">
            {firstName(r) || '—'}
          </span>
        ),
      },
      {
        title: 'Num examen',
        key: 'matricule',
        width: 140,
        sorter: (a: any, b: any) =>
          String(matricule(a)).localeCompare(String(matricule(b)), 'fr', {
            numeric: true,
          }),
        render: (_: any, r: any) => (
          <span className="rounded-md bg-emerald-50 px-2 py-0.5 font-mono text-xs font-medium text-emerald-700 tabular-nums dark:bg-emerald-950/40 dark:text-emerald-400">
            {matricule(r) || '—'}
          </span>
        ),
      },
    ];

    cols.push({
      key: 'actions',
      width: 48,
      align: 'right' as const,
      render: (_: any, record: any) => (
        <Popconfirm
          title="Retirer ce candidat ?"
          okText="Supprimer"
          cancelText="Annuler"
          okButtonProps={{ danger: true }}
          onConfirm={() => deleteSingle(record.id)}
        >
          <Button
            type="text"
            danger
            size="small"
            aria-label="Supprimer le candidat"
            icon={<DeleteOutlined />}
            className="opacity-0 transition-opacity group-hover:opacity-100 focus:opacity-100"
          />
        </Popconfirm>
      ),
    });
    return cols;
  }, [students]);

  const hasStudents = students.length > 0;
  const headerOptions = csvHeaders.map((h) => ({ value: h, label: h }));

  return (
    <div
      className="grid grid-cols-1 gap-4 lg:grid-cols-[300px_minmax(0,1fr)]"
      style={{ height: PANEL_HEIGHT, minHeight: 480 }}
    >
      {/* ─── Sidebar : actions ─────────────────────────────────────────── */}
      <aside className="flex min-h-0 flex-col gap-3 overflow-hidden">
        {/* KPI */}
        <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-gradient-to-br from-emerald-50 to-white p-4 dark:border-slate-800 dark:from-emerald-950/40 dark:to-slate-900">
          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-emerald-600 text-lg text-white shadow-sm">
            <TeamOutlined />
          </div>
          <div className="leading-tight">
            <div className="text-2xl font-semibold text-slate-900 tabular-nums dark:text-white">
              {students.length}
            </div>
            <div className="text-xs text-slate-500">candidats importés</div>
          </div>
        </div>

        {/* Import */}
        <section className="flex min-h-0 flex-1 flex-col rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <SectionLabel step={1}>Fichier CSV</SectionLabel>
          {csvFile ? (
            <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50/60 px-3 py-2 text-sm dark:border-emerald-900 dark:bg-emerald-950/30">
              <FileTextOutlined className="text-emerald-600" />
              <span
                className="flex-1 truncate font-medium"
                title={csvFile.name}
              >
                {csvFile.name}
              </span>
              <Button
                type="text"
                size="small"
                aria-label="Retirer le fichier"
                icon={<CloseOutlined />}
                onClick={resetFile}
              />
            </div>
          ) : (
            <Upload.Dragger
              accept=".csv,text/csv"
              showUploadList={false}
              beforeUpload={handleFileSelect}
              className="[&_.ant-upload-btn]:!py-3"
            >
              <InboxOutlined className="text-2xl text-emerald-600" />
              <p className="mt-1 text-xs font-medium text-slate-700 dark:text-slate-200">
                Glisser ou cliquer
              </p>
              <p className="text-[11px] text-slate-400">
                Format : nom,prenom,num_examen
              </p>
            </Upload.Dragger>
          )}

          <div
            className={`mt-4 flex flex-col gap-3 transition-opacity duration-300 ${
              csvHeaders.length
                ? 'opacity-100'
                : 'pointer-events-none opacity-40'
            }`}
          >
            <div>
              <SectionLabel step={2}>Correspondance</SectionLabel>
              <Select
                size="middle"
                value={assocKey || undefined}
                onChange={setAssocKey}
                placeholder="Colonne identifiant"
                prefix={<KeyOutlined className="text-emerald-600" />}
                className="w-full"
                options={headerOptions}
              />
            </div>
            <div className="flex gap-2">
              <Select
                value={sortColumn || undefined}
                onChange={setSortColumn}
                placeholder="Tri"
                prefix={<SortAscendingOutlined className="text-emerald-600" />}
                className="min-w-0 flex-1"
                options={headerOptions}
              />
              <Segmented
                value={sortDirection}
                onChange={(v) => setSortDirection(v as 'asc' | 'desc')}
                options={[
                  { value: 'asc', label: 'A→Z' },
                  { value: 'desc', label: 'Z→A' },
                ]}
              />
            </div>
          </div>

          <div className="mt-auto pt-4">
            <SectionLabel step={3}>Importer</SectionLabel>
            <Button
              type="primary"
              block
              icon={<UsergroupAddOutlined />}
              loading={uploading}
              disabled={!csvFile || !assocKey}
              onClick={handleUpload}
            >
              Importer les candidats
            </Button>
            {uploadResult && (
              <div className="mt-2 flex items-start gap-1.5 text-[11px] text-emerald-700 dark:text-emerald-400">
                <CheckCircleFilled className="mt-0.5" />
                <span>
                  {uploadResult.inserted || 0} ajoutés ·{' '}
                  {uploadResult.skipped || 0} ignorés · clé «{' '}
                  {uploadResult.assocKey || assocKey} »
                </span>
              </div>
            )}
          </div>
        </section>

        {/* Exports */}
        <section className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <SectionLabel>Documents</SectionLabel>
          <div className="grid grid-cols-2 gap-2">
            <Button
              icon={<FilePdfOutlined />}
              disabled={!hasStudents}
              href={studentApi.exportUrl(examId, 'pdf')}
              target="_blank"
            >
              Émargement
            </Button>
            <Button
              icon={<FileTextOutlined />}
              disabled={!hasStudents}
              href={studentApi.exportUrl(examId, 'csv')}
              target="_blank"
            >
              CSV
            </Button>
          </div>
        </section>
      </aside>

      {/* ─── Liste ─────────────────────────────────────────────────────── */}
      <section className="flex min-h-0 flex-col overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <header className="flex h-14 shrink-0 items-center gap-3 border-b border-slate-100 px-4 dark:border-slate-800">
          {selectedRowKeys.length > 0 ? (
            <div className="flex flex-1 items-center gap-3">
              <span className="rounded-full bg-emerald-600 px-2.5 py-0.5 text-xs font-semibold text-white tabular-nums">
                {selectedRowKeys.length}
              </span>
              <span className="text-sm text-slate-600 dark:text-slate-300">
                sélectionné(s)
              </span>
              <Button
                type="link"
                size="small"
                onClick={() => setSelectedRowKeys([])}
              >
                Désélectionner
              </Button>
              <div className="flex-1" />
              <Popconfirm
                title={`Supprimer ${selectedRowKeys.length} candidat(s) ?`}
                okText="Supprimer"
                cancelText="Annuler"
                okButtonProps={{ danger: true }}
                onConfirm={deleteMultiple}
              >
                <Button danger size="small" icon={<DeleteOutlined />}>
                  Supprimer
                </Button>
              </Popconfirm>
            </div>
          ) : (
            <>
              <h3 className="m-0 text-sm font-semibold text-slate-800 dark:text-slate-100">
                Candidats
              </h3>
              {search && (
                <span className="text-xs text-slate-400 tabular-nums">
                  {filtered.length} / {students.length}
                </span>
              )}
              <div className="flex-1" />
              <Input
                allowClear
                size="small"
                placeholder="Rechercher…"
                prefix={<SearchOutlined className="text-slate-400" />}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="!w-64"
                aria-label="Rechercher un candidat"
              />
            </>
          )}
        </header>

        <div className="min-h-0 flex-1">
          <Table
            size="small"
            columns={columns}
            dataSource={filtered}
            rowKey="id"
            loading={isLoading}
            rowClassName="group"
            rowSelection={{ selectedRowKeys, onChange: setSelectedRowKeys }}
            scroll={{ y: TABLE_BODY_HEIGHT }}
            pagination={{
              pageSize: 50,
              size: 'small',
              showSizeChanger: false,
              hideOnSinglePage: true,
              className: '!my-2 !px-4',
            }}
            locale={{
              emptyText: (
                <Empty
                  image={Empty.PRESENTED_IMAGE_SIMPLE}
                  description={
                    search
                      ? 'Aucun résultat'
                      : 'Importez un fichier CSV pour ajouter des candidats'
                  }
                />
              ),
            }}
          />
        </div>
      </section>
    </div>
  );
}
