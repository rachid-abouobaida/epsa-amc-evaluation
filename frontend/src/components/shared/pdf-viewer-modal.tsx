'use client';

import {
  DownloadOutlined,
  FilePdfOutlined,
  LeftOutlined,
  ReloadOutlined,
  RightOutlined,
  ZoomInOutlined,
  ZoomOutOutlined,
} from '@ant-design/icons';
import { Alert, Button, InputNumber, Modal, Spin } from 'antd';
import { useEffect, useRef, useState } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';

export interface PdfViewerModalProps {
  open: boolean;
  title?: string;
  url?: string | null;
  downloadUrl?: string | null;
  downloadName?: string;
  onClose: () => void;
  width?: string | number;
}

/**
 * Lecteur PDF intégré basé sur PDF.js.
 *
 * Le document est chargé côté client puis rendu dans un canvas : aucun
 * téléchargement automatique n'est déclenché, même si le navigateur est
 * configuré pour télécharger les PDF au lieu de les afficher.
 */
export function PdfViewerModal({
  open,
  title = 'Aperçu du PDF',
  url,
  downloadUrl,
  downloadName,
  onClose,
  width = 'min(1200px, 96vw)',
}: PdfViewerModalProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [pdf, setPdf] = useState<PDFDocumentProxy | null>(null);
  const [pageNumber, setPageNumber] = useState(1);
  const [numPages, setNumPages] = useState(0);
  const [scale, setScale] = useState(1.15);
  const [loading, setLoading] = useState(false);
  const [rendering, setRendering] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    if (!open || !url) {
      setPdf(null);
      setNumPages(0);
      setPageNumber(1);
      setLoading(false);
      setError(null);
      return;
    }

    let cancelled = false;
    let loadingTask: ReturnType<typeof import('pdfjs-dist').getDocument> | null =
      null;
    setLoading(true);
    setError(null);
    setPdf(null);
    setNumPages(0);
    setPageNumber(1);

    (async () => {
      const pdfjs = await import('pdfjs-dist');
      pdfjs.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.mjs';

      const response = await fetch(url, { credentials: 'same-origin' });
      if (!response.ok) {
        throw new Error(
          `Le document n’a pas pu être chargé (HTTP ${response.status}).`,
        );
      }
      const data = await response.arrayBuffer();
      if (cancelled) return;

      loadingTask = pdfjs.getDocument({ data });
      const documentProxy = await loadingTask.promise;
      if (cancelled) {
        void loadingTask.destroy();
        return;
      }
      setPdf(documentProxy);
      setNumPages(documentProxy.numPages);
    })()
      .catch((reason: unknown) => {
        if (cancelled) return;
        setError(
          reason instanceof Error
            ? reason.message
            : 'Impossible de charger le document.',
        );
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
      if (loadingTask) void loadingTask.destroy();
    };
  }, [open, url, reloadKey]);

  useEffect(() => {
    if (!pdf || !canvasRef.current) return;

    let cancelled = false;
    let renderTask: { cancel: () => void; promise: Promise<void> } | null = null;

    (async () => {
      setRendering(true);
      try {
        const page = await pdf.getPage(pageNumber);
        if (cancelled || !canvasRef.current) return;

        const viewport = page.getViewport({ scale });
        const canvas = canvasRef.current;
        if (!canvas) return;

        const ratio = window.devicePixelRatio || 1;
        canvas.width = Math.floor(viewport.width * ratio);
        canvas.height = Math.floor(viewport.height * ratio);
        canvas.style.width = `${Math.floor(viewport.width)}px`;
        canvas.style.height = `${Math.floor(viewport.height)}px`;

        renderTask = page.render({
          canvas,
          viewport,
          transform:
            ratio === 1 ? undefined : [ratio, 0, 0, ratio, 0, 0],
        });
        await renderTask.promise;
      } catch (reason: unknown) {
        const name =
          reason && typeof reason === 'object' && 'name' in reason
            ? String((reason as { name?: string }).name)
            : '';
        if (!cancelled && name !== 'RenderingCancelledException') {
          setError(
            reason instanceof Error
              ? reason.message
              : 'Impossible d’afficher cette page.',
          );
        }
      } finally {
        if (!cancelled) setRendering(false);
      }
    })();

    return () => {
      cancelled = true;
      renderTask?.cancel();
    };
  }, [pdf, pageNumber, scale]);

  const goToPage = (next: number) => {
    if (!numPages) return;
    setPageNumber(Math.min(numPages, Math.max(1, next)));
  };

  return (
    <Modal
      open={open}
      title={
        <span className="flex min-w-0 items-center gap-2">
          <FilePdfOutlined className="shrink-0 text-red-500" />
          <span className="truncate">{title}</span>
        </span>
      }
      onCancel={onClose}
      width={width}
      destroyOnHidden
      styles={{ body: { padding: 12 } }}
      footer={[
        <Button key="close" onClick={onClose}>
          Fermer
        </Button>,
        downloadUrl ? (
          <a
            key="download"
            href={downloadUrl}
            download={downloadName}
            className="inline-flex h-8 items-center gap-2 rounded-md bg-emerald-600 px-3 text-xs font-medium text-white transition-colors hover:bg-emerald-700"
          >
            <DownloadOutlined />
            Télécharger
          </a>
        ) : null,
      ]}
    >
      {loading ? (
        <div className="flex h-[78vh] flex-col items-center justify-center gap-3 rounded-lg bg-slate-50 dark:bg-slate-900">
          <Spin size="large" />
          <span className="text-xs text-slate-500">Chargement du PDF…</span>
        </div>
      ) : error ? (
        <Alert
          type="error"
          showIcon
          title="Aperçu indisponible"
          description={error}
          action={
            <Button
              size="small"
              icon={<ReloadOutlined />}
              onClick={() => setReloadKey((key) => key + 1)}
            >
              Réessayer
            </Button>
          }
        />
      ) : pdf ? (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 dark:border-slate-700 dark:bg-slate-900">
            <div className="flex items-center gap-1.5">
              <Button
                size="small"
                icon={<LeftOutlined />}
                disabled={pageNumber <= 1}
                onClick={() => goToPage(pageNumber - 1)}
                aria-label="Page précédente"
              />
              <InputNumber
                size="small"
                min={1}
                max={Math.max(1, numPages)}
                value={pageNumber}
                onChange={(value) => goToPage(Number(value) || 1)}
                className="!w-16"
                aria-label="Numéro de page"
              />
              <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                / {numPages}
              </span>
              <Button
                size="small"
                icon={<RightOutlined />}
                disabled={pageNumber >= numPages}
                onClick={() => goToPage(pageNumber + 1)}
                aria-label="Page suivante"
              />
            </div>
            <div className="flex items-center gap-1.5">
              {rendering ? (
                <span className="text-[11px] text-slate-400">Rendu…</span>
              ) : null}
              <Button
                size="small"
                icon={<ZoomOutOutlined />}
                onClick={() =>
                  setScale((value) => Math.max(0.5, value - 0.15))
                }
                aria-label="Zoom arrière"
              />
              <span className="min-w-12 text-center text-[11px] text-slate-500">
                {Math.round(scale * 100)} %
              </span>
              <Button
                size="small"
                icon={<ZoomInOutlined />}
                onClick={() =>
                  setScale((value) => Math.min(2.5, value + 0.15))
                }
                aria-label="Zoom avant"
              />
            </div>
          </div>

          <div className="max-h-[70vh] overflow-auto rounded-lg border border-slate-200 bg-slate-200 p-3 dark:border-slate-700 dark:bg-slate-950">
            <canvas
              ref={canvasRef}
              className="mx-auto block bg-white shadow-sm"
            />
          </div>
        </div>
      ) : (
        <div className="flex h-[40vh] items-center justify-center rounded-lg bg-slate-50 text-sm text-slate-500 dark:bg-slate-900">
          Aucun document à afficher.
        </div>
      )}
    </Modal>
  );
}
