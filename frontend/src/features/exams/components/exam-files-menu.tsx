'use client';

import { useState } from 'react';
import { Button, Dropdown, Spin, Typography, Space } from 'antd';
import {
  FolderOpenOutlined,
  DownloadOutlined,
  EyeOutlined,
  CheckCircleOutlined,
  CloseCircleOutlined,
} from '@ant-design/icons';
import { PdfViewerModal } from '@/components/shared/pdf-viewer-modal';
import { amcApi } from '@/libs/api/evalia-api';

interface ExamFilesMenuProps {
  examId: string | number;
}

interface ExamFile {
  key?: string;
  label: string;
  path: string;
  download?: string;
  exists: boolean;
}

export function ExamFilesMenu({ examId }: ExamFilesMenuProps) {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [files, setFiles] = useState<ExamFile[]>([]);
  const [pdfViewer, setPdfViewer] = useState<{
    title: string;
    url: string;
    downloadName?: string;
  } | null>(null);

  const fetchFiles = async () => {
    if (files.length > 0) return;
    setLoading(true);
    try {
      const data = await amcApi.files(examId);
      setFiles(Array.isArray(data) ? data : []);
    } catch {
      setFiles([]);
    } finally {
      setLoading(false);
    }
  };

  const handleOpenChange = (nextOpen: boolean) => {
    setOpen(nextOpen);
    if (nextOpen) {
      fetchFiles();
    }
  };

  const handleFile = (file: ExamFile) => {
    if (!file.exists) return;
    const url = amcApi.downloadUrl(examId, file.path);
    if (file.path.toLowerCase().endsWith('.pdf')) {
      setPdfViewer({
        title: file.label,
        url,
        downloadName: file.download,
      });
      setOpen(false);
      return;
    }
    window.location.href = url;
  };

  const items = loading
    ? [
        {
          key: 'loading',
          label: (
            <div className="flex items-center justify-center py-4">
              <Spin size="small" />
            </div>
          ),
        },
      ]
    : files.length === 0
      ? [
          {
            key: 'empty',
            label: (
              <Typography.Text type="secondary" className="text-xs">
                Aucun fichier disponible
              </Typography.Text>
            ),
          },
        ]
      : files.map((file) => ({
          key: file.key || file.label,
          disabled: !file.exists,
          onClick: () => handleFile(file),
          label: (
            <div className="flex items-center justify-between gap-4 py-1">
              <Space orientation="horizontal" size="small">
                {file.exists ? (
                  <CheckCircleOutlined className="text-emerald-500" />
                ) : (
                  <CloseCircleOutlined className="text-slate-400" />
                )}
                <span
                  className={file.exists ? 'font-medium' : 'text-slate-400'}
                >
                  {file.label}
                </span>
              </Space>
              {file.exists &&
                (file.path.toLowerCase().endsWith('.pdf') ? (
                  <EyeOutlined
                    className="text-emerald-600"
                    title="Visualiser le PDF"
                  />
                ) : (
                  <DownloadOutlined
                    className="text-emerald-600"
                    title="Télécharger"
                  />
                ))}
            </div>
          ),
        }));

  return (
    <>
      <Dropdown
        menu={{ items }}
        trigger={['click']}
        open={open}
        onOpenChange={handleOpenChange}
        placement="bottomRight"
      >
        <Button
          type="text"
          size="small"
          icon={<FolderOpenOutlined />}
          title="Fichiers du projet"
        />
      </Dropdown>

      <PdfViewerModal
        open={Boolean(pdfViewer)}
        title={pdfViewer?.title}
        url={pdfViewer?.url}
        downloadUrl={pdfViewer?.url}
        downloadName={pdfViewer?.downloadName}
        onClose={() => setPdfViewer(null)}
      />
    </>
  );
}
