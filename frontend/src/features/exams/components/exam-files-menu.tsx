'use client';

import { useState } from 'react';
import { Button, Dropdown, Spin, Typography, Space, Tag } from 'antd';
import {
  FolderOpenOutlined,
  DownloadOutlined,
  CheckCircleOutlined,
  CloseCircleOutlined,
} from '@ant-design/icons';
import { amcApi } from '@/libs/api/evalia-api';

interface ExamFilesMenuProps {
  examId: string | number;
}

export function ExamFilesMenu({ examId }: ExamFilesMenuProps) {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [files, setFiles] = useState<any[]>([]);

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
          label: (
            <a
              href={
                file.exists ? amcApi.downloadUrl(examId, file.path) : undefined
              }
              download={file.exists ? file.download : undefined}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center justify-between gap-4 py-1"
            >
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
              {file.exists && <DownloadOutlined className="text-emerald-600" />}
            </a>
          ),
        }));

  return (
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
  );
}
