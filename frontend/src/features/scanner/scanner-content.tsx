'use client';

import { useCallback, useState, useMemo } from 'react';
import {
  Card,
  Button,
  Tag,
  Input,
  InputNumber,
  Select,
  Radio,
  Modal,
  Form,
  Space,
  Row,
  Col,
  Breadcrumb,
  Spin,
  Empty,
  Popconfirm,
  Alert,
  Typography,
} from 'antd';
import {
  ScanOutlined,
  SettingOutlined,
  ReloadOutlined,
  FolderAddOutlined,
  FolderOutlined,
  FileImageOutlined,
  FilePdfOutlined,
  DeleteOutlined,
  DownloadOutlined,
  SearchOutlined,
  UnorderedListOutlined,
  AppstoreOutlined,
  RotateRightOutlined,
  ZoomInOutlined,
  ZoomOutOutlined,
  CloseOutlined,
  CheckCircleOutlined,
  ExclamationCircleOutlined,
  InboxOutlined,
} from '@ant-design/icons';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { scannerApi } from '@/libs/api/evalia-api';
import { BatchScanPanel } from './batch-scan-panel';
import { PdfViewerModal } from '@/components/shared/pdf-viewer-modal';

export function ScannerContent() {
  const queryClient = useQueryClient();

  const [currentFolder, setCurrentFolder] = useState<string>('');
  const [breadcrumbs, setBreadcrumbs] = useState<string[]>([]);
  const [search, setSearch] = useState('');
  const [viewMode, setViewMode] = useState<'list' | 'grid'>('grid');
  const [sortKey, setSortKey] = useState<'name' | 'date' | 'size'>('date');

  // Preview state
  const [selectedItem, setSelectedItem] = useState<any | null>(null);
  const [rotation, setRotation] = useState(0);
  const [zoom, setZoom] = useState(1);

  // Dialogs
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [scanDialogOpen, setScanDialogOpen] = useState(false);
  const [pdfViewer, setPdfViewer] = useState<{
    title: string;
    url: string;
    downloadUrl: string;
    downloadName: string;
  } | null>(null);
  const [newFolderOpen, setNewFolderOpen] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');

  const [settingsForm] = Form.useForm();
  const [scanForm] = Form.useForm();
  const [scanning, setScanning] = useState(false);

  // Queries
  const { data: statusData, refetch: refetchStatus } = useQuery({
    queryKey: ['scannerStatus'],
    queryFn: () =>
      scannerApi
        .getStatus()
        .catch(() => ({ online: false, simulation: true, model: 'Scanner de démonstration' })),
  });

  const { data: settingsData } = useQuery({
    queryKey: ['scannerSettings'],
    queryFn: () => scannerApi.getSettings().catch(() => ({})),
  });

  const {
    data: files = [],
    isLoading: loadingFiles,
    refetch: refetchFiles,
  } = useQuery({
    queryKey: ['scannerFiles', currentFolder],
    queryFn: () => scannerApi.getFiles(currentFolder).catch(() => []),
  });

  const isOnline = Boolean(statusData?.online);
  const isSimulation = statusData?.simulation !== false;
  const scannerModel = statusData?.model || 'Scanner de démonstration';

  const refreshFiles = useCallback(() => {
    void refetchFiles();
  }, [refetchFiles]);

  const openBatchFolder = useCallback((folder: string) => {
    const crumbs = folder.split('/').filter(Boolean);
    setBreadcrumbs(crumbs);
    setCurrentFolder(crumbs.join('/'));
    setSelectedItem(null);
  }, []);

  // Navigate folder
  const navigateTo = (crumbs: string[]) => {
    setBreadcrumbs(crumbs);
    setCurrentFolder(crumbs.join('/'));
    setSelectedItem(null);
  };

  const handleOpenFolder = (folderName: string) => {
    navigateTo([...breadcrumbs, folderName]);
  };

  const handleFileClick = (file: any) => {
    const isFolder = file.type === 'folder' || file.type === 'dir';
    if (isFolder) {
      handleOpenFolder(file.name);
      return;
    }
    const rel = currentFolder ? `${currentFolder}/${file.name}` : file.name;
    if (file.name.toLowerCase().endsWith('.pdf')) {
      setPdfViewer({
        title: file.name,
        url: scannerApi.filePreviewUrl(rel),
        downloadUrl: scannerApi.fileDownloadUrl(rel),
        downloadName: file.name,
      });
      return;
    }
    setSelectedItem(file);
    setRotation(0);
    setZoom(1);
  };

  const handleCreateFolder = async () => {
    if (!newFolderName.trim()) return;
    try {
      await scannerApi.createFolder(newFolderName.trim(), currentFolder);
      toast.success('Dossier créé avec succès');
      setNewFolderOpen(false);
      setNewFolderName('');
      refetchFiles();
    } catch (err: any) {
      toast.error(err?.message || 'Erreur lors de la création du dossier');
    }
  };

  const handleDeleteItem = async (relPath: string) => {
    try {
      await scannerApi.deleteFile(relPath);
      toast.success('Fichier supprimé');
      if (selectedItem?.name === relPath) setSelectedItem(null);
      refetchFiles();
    } catch (err: any) {
      toast.error(err?.message || 'Erreur lors de la suppression');
    }
  };

  const handleSaveSettings = async (values: any) => {
    try {
      await scannerApi.updateSettings(values);
      toast.success('Paramètres du scanner enregistrés');
      setSettingsOpen(false);
      refetchStatus();
    } catch (err: any) {
      toast.error(
        err?.message || 'Erreur lors de la mise à jour des paramètres',
      );
    }
  };

  const handleStartScan = async (values: any) => {
    setScanning(true);
    try {
      await scannerApi.scan({
        ...values,
        folder: currentFolder,
      });
      toast.success('Numérisation terminée avec succès !');
      setScanDialogOpen(false);
      refetchFiles();
    } catch (err: any) {
      toast.error(err?.message || 'Erreur lors de la numérisation');
    } finally {
      setScanning(false);
    }
  };

  const sortedFiles = useMemo(() => {
    let list = [...files];
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      list = list.filter((f) => (f.name || '').toLowerCase().includes(q));
    }

    list.sort((a, b) => {
      // Folders first
      if (a.type !== b.type) return a.type === 'dir' ? -1 : 1;
      if (sortKey === 'name') return (a.name || '').localeCompare(b.name || '');
      if (sortKey === 'size') return (a.size || 0) - (b.size || 0);
      return (
        new Date(b.mtime || 0).getTime() - new Date(a.mtime || 0).getTime()
      );
    });

    return list;
  }, [files, search, sortKey]);

  const formatSize = (bytes?: number) => {
    if (!bytes) return '—';
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  };

  const selectedPreviewPath = selectedItem
    ? currentFolder
      ? `${currentFolder}/${selectedItem.name}`
      : selectedItem.name
    : null;

  return (
    <div className="space-y-6">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Typography.Title level={4} className="!mb-0">
              Scanner de démonstration
            </Typography.Title>
            <Tag
              color={isOnline ? 'success' : 'warning'}
              icon={
                isOnline ? (
                  <CheckCircleOutlined />
                ) : (
                  <ExclamationCircleOutlined />
                )
              }
            >
              {isOnline ? 'Prêt' : 'Indisponible'} ·{' '}
              {isSimulation ? 'Simulation' : scannerModel}
            </Tag>
          </div>
          <Typography.Text type="secondary" className="text-xs">
            Numérisez un lot de copies en temps réel et retrouvez les fichiers
            dans EPSA Évaluation.
          </Typography.Text>
        </div>

        <Space orientation="horizontal" size="small">
          <Button
            size="small"
            icon={<ReloadOutlined />}
            onClick={() => {
              refetchStatus();
              refetchFiles();
            }}
          >
            Actualiser
          </Button>
          <Button
            size="small"
            icon={<SettingOutlined />}
            onClick={() => {
              settingsForm.setFieldsValue({
                ...settingsData,
                defaultColor:
                  settingsData?.defaultColor === 'RGB24'
                    ? 'Color'
                    : settingsData?.defaultColor,
                simulationPages: settingsData?.simulationPages ?? 2,
              });
              setSettingsOpen(true);
            }}
          >
            Paramètres
          </Button>
          <Button
            icon={<ScanOutlined />}
            onClick={() => setScanDialogOpen(true)}
          >
            Scan unitaire
          </Button>
        </Space>
      </div>

      <BatchScanPanel
        onOpenFolder={openBatchFolder}
        onRefreshFiles={refreshFiles}
      />

      {/* Main File Explorer & Inline Viewer */}
      <div className="flex flex-col items-stretch gap-4 lg:flex-row">
        {/* Left: File Browser */}
        <Card
          className={`border-slate-200 shadow-xs transition-all dark:border-slate-800 ${
            selectedItem ? 'lg:w-1/2' : 'w-full'
          }`}
        >
          {/* Browser Toolbar */}
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3 dark:border-slate-800">
            <Breadcrumb
              items={[
                {
                  title: (
                    <span
                      onClick={() => navigateTo([])}
                      className="cursor-pointer text-xs font-medium hover:text-emerald-600"
                    >
                      Racine
                    </span>
                  ),
                },
                ...breadcrumbs.map((crumb, idx) => ({
                  title: (
                    <span
                      key={crumb}
                      onClick={() => navigateTo(breadcrumbs.slice(0, idx + 1))}
                      className="cursor-pointer text-xs hover:text-emerald-600"
                    >
                      {crumb}
                    </span>
                  ),
                })),
              ]}
            />

            <Space orientation="horizontal" size="small">
              <Input
                placeholder="Rechercher..."
                prefix={<SearchOutlined />}
                size="small"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                allowClear
                style={{ width: 140 }}
              />
              <Radio.Group
                size="small"
                value={viewMode}
                onChange={(e) => setViewMode(e.target.value)}
              >
                <Radio.Button value="grid">
                  <AppstoreOutlined />
                </Radio.Button>
                <Radio.Button value="list">
                  <UnorderedListOutlined />
                </Radio.Button>
              </Radio.Group>
              <Button
                size="small"
                icon={<FolderAddOutlined />}
                onClick={() => setNewFolderOpen(true)}
              />
            </Space>
          </div>

          {/* Explorer Content */}
          {loadingFiles ? (
            <div className="py-20 text-center">
              <Spin />
            </div>
          ) : sortedFiles.length === 0 ? (
            <div className="py-12 text-center text-slate-400">
              <Empty description="Ce dossier est vide" />
            </div>
          ) : viewMode === 'grid' ? (
            <div className="grid max-h-[600px] grid-cols-2 gap-3 overflow-y-auto pr-1 sm:grid-cols-3 md:grid-cols-4">
              {sortedFiles.map((file) => {
                const isDir = file.type === 'folder' || file.type === 'dir';
                const isSelected = selectedItem?.name === file.name;

                return (
                  <div
                    key={file.name}
                    onClick={() => handleFileClick(file)}
                    className={`flex cursor-pointer flex-col items-center rounded-xl border p-3 text-center transition-all ${
                      isSelected
                        ? 'border-emerald-500 bg-emerald-50/50 dark:bg-emerald-950/30'
                        : 'border-slate-200 bg-white hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900'
                    }`}
                  >
                    <div className="mb-2 flex h-12 w-12 items-center justify-center rounded-lg">
                      {isDir ? (
                        <FolderOutlined className="text-3xl text-amber-500" />
                      ) : file.name.endsWith('.pdf') ? (
                        <FilePdfOutlined className="text-3xl text-red-500" />
                      ) : (
                        <FileImageOutlined className="text-3xl text-emerald-600" />
                      )}
                    </div>
                    <span
                      className="w-full truncate text-xs font-medium text-slate-800 dark:text-slate-100"
                      title={file.name}
                    >
                      {file.name}
                    </span>
                    <span className="mt-0.5 text-[10px] text-slate-400">
                      {isDir ? 'Dossier' : formatSize(file.size)}
                    </span>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="max-h-[600px] space-y-1 overflow-y-auto">
              {sortedFiles.map((file) => {
                const isDir = file.type === 'folder' || file.type === 'dir';
                const isSelected = selectedItem?.name === file.name;

                return (
                  <div
                    key={file.name}
                    onClick={() => handleFileClick(file)}
                    className={`flex cursor-pointer items-center justify-between rounded-lg p-2 text-xs ${
                      isSelected
                        ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                    }`}
                  >
                    <div className="flex items-center gap-2 truncate">
                      {isDir ? (
                        <FolderOutlined className="text-base text-amber-500" />
                      ) : (
                        <FileImageOutlined className="text-base text-emerald-600" />
                      )}
                      <span className="truncate font-medium">{file.name}</span>
                    </div>
                    <div className="flex shrink-0 items-center gap-4 text-slate-400">
                      <span>{isDir ? 'Dossier' : formatSize(file.size)}</span>
                      <Popconfirm
                        title="Supprimer définitivement ?"
                        okText="Supprimer"
                        cancelText="Annuler"
                        okButtonProps={{ danger: true }}
                        onConfirm={(e) => {
                          e?.stopPropagation();
                          const rel = currentFolder
                            ? `${currentFolder}/${file.name}`
                            : file.name;
                          handleDeleteItem(rel);
                        }}
                      >
                        <Button
                          size="small"
                          type="text"
                          danger
                          icon={<DeleteOutlined />}
                          onClick={(e) => e.stopPropagation()}
                        />
                      </Popconfirm>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </Card>

        {/* Right: Inline Document Previewer */}
        {selectedItem && (
          <Card
            className="flex flex-col border-slate-200 shadow-xs lg:w-1/2 dark:border-slate-800"
            title={
              <div className="flex items-center justify-between">
                <span
                  className="max-w-[200px] truncate text-xs font-semibold"
                  title={selectedItem.name}
                >
                  {selectedItem.name}
                </span>
                <Space orientation="horizontal" size="small">
                  <Button
                    size="small"
                    icon={<RotateRightOutlined />}
                    onClick={() => setRotation((r) => (r + 90) % 360)}
                    title="Pivoter"
                  />
                  <Button
                    size="small"
                    icon={<ZoomInOutlined />}
                    onClick={() => setZoom((z) => Math.min(3, z + 0.2))}
                    title="Zoom avant"
                  />
                  <Button
                    size="small"
                    icon={<ZoomOutOutlined />}
                    onClick={() => setZoom((z) => Math.max(0.4, z - 0.2))}
                    title="Zoom arrière"
                  />
                  <a
                    href={scannerApi.fileDownloadUrl(
                      currentFolder
                        ? `${currentFolder}/${selectedItem.name}`
                        : selectedItem.name,
                    )}
                    download={selectedItem.name}
                  >
                    <Button
                      size="small"
                      icon={<DownloadOutlined />}
                      title="Télécharger"
                    />
                  </a>
                  <Button
                    size="small"
                    type="text"
                    icon={<CloseOutlined />}
                    onClick={() => setSelectedItem(null)}
                    title="Fermer la prévisualisation"
                  />
                </Space>
              </div>
            }
          >
            <div className="relative flex h-[520px] w-full items-center justify-center overflow-hidden rounded-lg bg-slate-900">
              {selectedItem.name.toLowerCase().endsWith('.pdf') ? (
                <iframe
                  key={selectedItem.name}
                  src={scannerApi.filePreviewUrl(selectedPreviewPath || selectedItem.name)}
                  title={selectedItem.name}
                  className="h-full w-full rounded-lg bg-white"
                />
              ) : (
                <img
                  src={scannerApi.filePreviewUrl(selectedPreviewPath || selectedItem.name)}
                  alt={selectedItem.name}
                  style={{
                    transform: `rotate(${rotation}deg) scale(${zoom})`,
                    transition: 'transform 0.2s ease',
                    maxHeight: '100%',
                    maxWidth: '100%',
                    objectFit: 'contain',
                  }}
                />
              )}
            </div>
          </Card>
        )}
      </div>

      {/* Settings Modal */}
      <Modal
        open={settingsOpen}
        title="Configuration de la numérisation"
        onCancel={() => setSettingsOpen(false)}
        onOk={() => settingsForm.submit()}
        okText="Enregistrer"
        cancelText="Annuler"
        destroyOnHidden
      >
        <Alert
          type="info"
          showIcon
          className="!mb-4"
          title="Scanner simulé"
          description="Aucun matériel n’est requis : les pages sont générées à partir des copies de démonstration."
        />
        <Form
          form={settingsForm}
          layout="vertical"
          onFinish={handleSaveSettings}
          className="mt-2"
        >
          <Row gutter={16}>
            <Col span={12}>
              <Form.Item name="defaultDpi" label="Résolution par défaut">
                <Select
                  options={[
                    { value: 150, label: '150 DPI (Rapide)' },
                    { value: 200, label: '200 DPI (Standard)' },
                    { value: 300, label: '300 DPI (Recommandé)' },
                    { value: 600, label: '600 DPI (Haute précision)' },
                  ]}
                />
              </Form.Item>
            </Col>
            <Col span={12}>
              <Form.Item name="defaultColor" label="Mode couleur">
                <Select
                  options={[
                    { value: 'Color', label: 'Couleur 24-bit' },
                    { value: 'Grayscale', label: 'Niveaux de gris' },
                    { value: 'BlackAndWhite', label: 'Noir et blanc' },
                  ]}
                />
              </Form.Item>
            </Col>
          </Row>
          <Row gutter={16}>
            <Col span={12}>
              <Form.Item name="defaultFormat" label="Format de sortie">
                <Select
                  options={[
                    { value: 'application/pdf', label: 'PDF multipage' },
                    { value: 'image/jpeg', label: 'Images JPEG' },
                  ]}
                />
              </Form.Item>
            </Col>
            <Col span={12}>
              <Form.Item name="simulationPages" label="Pages par numérisation">
                <InputNumber min={1} max={10} className="!w-full" />
              </Form.Item>
            </Col>
          </Row>
        </Form>
      </Modal>

      {/* Scan Dialog */}
      <Modal
        open={scanDialogOpen}
        title={
          <div className="flex items-center gap-2">
            <ScanOutlined className="text-emerald-600" />
            <span>Lancer une numérisation</span>
          </div>
        }
        onCancel={() => setScanDialogOpen(false)}
        onOk={() => scanForm.submit()}
        confirmLoading={scanning}
        okText="Lancer la numérisation"
        cancelText="Annuler"
        destroyOnHidden
      >
        <Alert
          type="info"
          showIcon
          className="!mb-4"
          title="Mode simulation"
          description="Les pages générées proviennent des copies de démonstration disponibles dans EPSA Évaluation."
        />
        <Form
          form={scanForm}
          layout="vertical"
          initialValues={{
            source: 'ADF',
            resolution: 300,
            colorMode: 'Color',
            duplex: false,
            pages: 2,
            format: 'application/pdf',
          }}
          onFinish={handleStartScan}
          className="mt-2"
        >
          <Form.Item name="source" label="Source d’alimentation">
            <Select
              options={[
                {
                  value: 'ADF',
                  label: 'Chargeur automatique (simulé)',
                },
                { value: 'Platen', label: 'Vitre d’exposition (simulée)' },
              ]}
            />
          </Form.Item>

          <Row gutter={16}>
            <Col span={12}>
              <Form.Item name="pages" label="Nombre de pages">
                <InputNumber min={1} max={10} className="!w-full" />
              </Form.Item>
            </Col>
            <Col span={12}>
              <Form.Item name="format" label="Format de sortie">
                <Select
                  options={[
                    { value: 'application/pdf', label: 'PDF multipage' },
                    { value: 'image/jpeg', label: 'Images JPEG' },
                  ]}
                />
              </Form.Item>
            </Col>
          </Row>

          <Row gutter={16}>
            <Col span={12}>
              <Form.Item name="resolution" label="Résolution (DPI)">
                <Select
                  options={[
                    { value: 150, label: '150 DPI (Rapide)' },
                    { value: 200, label: '200 DPI (Standard)' },
                    { value: 300, label: '300 DPI (Recommandé)' },
                    { value: 600, label: '600 DPI (Haute précision)' },
                  ]}
                />
              </Form.Item>
            </Col>

            <Col span={12}>
              <Form.Item name="colorMode" label="Mode couleur">
                <Select
                  options={[
                    { value: 'Color', label: 'Couleur 24-bit' },
                    { value: 'Grayscale', label: 'Niveaux de gris' },
                    { value: 'BlackAndWhite', label: 'Noir et blanc' },
                  ]}
                />
              </Form.Item>
            </Col>
          </Row>

          <Form.Item name="duplex" label="Numérisation recto-verso (Duplex)">
            <Radio.Group
              options={[
                { label: 'Recto seul', value: false },
                { label: 'Recto-Verso (Duplex)', value: true },
              ]}
            />
          </Form.Item>
        </Form>
      </Modal>

      {/* New Folder Modal */}
      <Modal
        open={newFolderOpen}
        title="Créer un nouveau sous-dossier"
        onCancel={() => setNewFolderOpen(false)}
        onOk={handleCreateFolder}
        okText="Créer"
        cancelText="Annuler"
        destroyOnHidden
      >
        <div className="py-2">
          <Input
            placeholder="Nom du dossier..."
            value={newFolderName}
            onChange={(e) => setNewFolderName(e.target.value)}
            onPressEnter={handleCreateFolder}
          />
        </div>
      </Modal>

      <PdfViewerModal
        open={Boolean(pdfViewer)}
        title={pdfViewer?.title}
        url={pdfViewer?.url}
        downloadUrl={pdfViewer?.downloadUrl}
        downloadName={pdfViewer?.downloadName}
        onClose={() => setPdfViewer(null)}
      />
    </div>
  );
}
