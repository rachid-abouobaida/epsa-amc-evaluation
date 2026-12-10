'use client';

import { useState } from 'react';
import { Modal, Upload, Select, Button, Typography, Space } from 'antd';
import {
  InboxOutlined,
  UploadOutlined,
  FileZipOutlined,
} from '@ant-design/icons';
import { toast } from 'sonner';
import { examApi } from '@/libs/api/evalia-api';

interface PortableImportModalProps {
  open: boolean;
  onClose: () => void;
  onSuccess: () => void;
}

export function PortableImportModal({
  open,
  onClose,
  onSuccess,
}: PortableImportModalProps) {
  const [file, setFile] = useState<File | null>(null);
  const [format, setFormat] = useState('zip');
  const [loading, setLoading] = useState(false);

  const handleImport = async () => {
    if (!file) {
      toast.error('Veuillez sélectionner une archive à importer.');
      return;
    }

    setLoading(true);
    try {
      const res = await examApi.importPortable(file, format);
      toast.success(
        `Examen importé avec succès : ${res?.title || 'Examen importé'}`,
      );
      setFile(null);
      onSuccess();
      onClose();
    } catch (err: any) {
      toast.error(
        err?.message || "Erreur lors de l'importation de l'examen portable.",
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal
      open={open}
      title={
        <Space orientation="horizontal">
          <FileZipOutlined className="text-lg text-emerald-600" />
          <span>Importer un examen portable</span>
        </Space>
      }
      onCancel={onClose}
      footer={[
        <Button key="cancel" onClick={onClose} disabled={loading}>
          Annuler
        </Button>,
        <Button
          key="submit"
          type="primary"
          icon={<UploadOutlined />}
          loading={loading}
          disabled={!file}
          onClick={handleImport}
        >
          Importer l'examen
        </Button>,
      ]}
      destroyOnHidden
    >
      <div className="space-y-4 py-2">
        <Typography.Paragraph type="secondary" className="text-sm">
          Sélectionnez une archive portable d'examen (.zip ou .tar) exportée
          depuis une autre instance EPSA Évaluation.
        </Typography.Paragraph>

        <Upload.Dragger
          maxCount={1}
          accept=".zip,.tar,application/zip,application/x-tar"
          beforeUpload={(f) => {
            setFile(f);
            return false;
          }}
          onRemove={() => setFile(null)}
          fileList={file ? [file as any] : []}
        >
          <p className="ant-upload-drag-icon">
            <InboxOutlined className="text-4xl text-emerald-600" />
          </p>
          <p className="ant-upload-text text-sm font-medium">
            Glissez-déposez l'archive ici, ou cliquez pour parcourir
          </p>
          <p className="ant-upload-hint text-xs text-slate-500">
            Formats acceptés : .zip, .tar (taille max conseillée 10 Go)
          </p>
        </Upload.Dragger>

        <div>
          <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
            Format d'archive
          </label>
          <Select
            value={format}
            onChange={setFormat}
            className="w-full"
            options={[
              { value: 'zip', label: 'Archive ZIP (.zip)' },
              { value: 'tar', label: 'Archive TAR (.tar)' },
            ]}
          />
        </div>
      </div>
    </Modal>
  );
}
