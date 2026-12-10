/**
 * EVALIA API Client for Next.js BFF architecture.
 *
 * All requests route through `/api/backend` which proxies to the EVALIA Node.js backend.
 */

const BASE_URL = '/api/backend';

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const url = `${BASE_URL}${path.startsWith('/') ? path : `/${path}`}`;
  const headers = new Headers(options.headers || {});

  if (!headers.has('Content-Type') && !(options.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
  }

  const response = await fetch(url, {
    ...options,
    headers,
  });

  if (!response.ok) {
    let errorData: any;
    try {
      errorData = await response.json();
    } catch {
      errorData = { message: response.statusText || 'Request failed' };
    }
    const message =
      errorData?.error || errorData?.message || `HTTP ${response.status}`;
    const error = new Error(message);
    (error as any).status = response.status;
    (error as any).data = errorData;
    throw error;
  }

  // Handle empty or 204 responses
  if (response.status === 204) {
    return null as T;
  }

  const contentType = response.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    return response.json();
  }

  return response.text() as Promise<T>;
}

function withAsyncPayload(data: Record<string, any> = {}, forceSync = false) {
  return {
    ...data,
    async: !forceSync,
    sync: forceSync,
  };
}

// ─── Exams ────────────────────────────────────────────────────────────────────
export const examApi = {
  list: () => request<any[]>('/exams'),
  get: (id: string | number) => request<any>(`/exams/${id}`),
  create: (data: any) =>
    request<any>('/exams', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  update: (id: string | number, data: any) =>
    request<any>(`/exams/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    }),
  delete: (id: string | number) =>
    request<any>(`/exams/${id}`, {
      method: 'DELETE',
    }),
  exportPortableUrl: (id: string | number, format = 'zip') =>
    `${BASE_URL}/exams/${id}/export-portable?format=${encodeURIComponent(format)}`,
  importPortable: (file: File, format = '') => {
    const fd = new FormData();
    fd.append('archive', file);
    if (format) fd.append('format', format);
    return request<any>('/exams/import-portable', {
      method: 'POST',
      body: fd,
    });
  },
};

// ─── Students ─────────────────────────────────────────────────────────────────
export const studentApi = {
  list: (examId: string | number) => request<any[]>(`/students/${examId}`),
  exportUrl: (examId: string | number, format = 'pdf') =>
    `${BASE_URL}/students/export/${examId}?format=${encodeURIComponent(format)}`,
  uploadCsv: (
    examId: string | number,
    file: File,
    assocKey?: string,
    sortColumn?: string,
    sortDirection?: string,
  ) => {
    const fd = new FormData();
    fd.append('file', file);
    if (assocKey) fd.append('assocKey', assocKey);
    if (sortColumn) fd.append('sortColumn', sortColumn);
    if (sortDirection) fd.append('sortDirection', sortDirection);
    return request<any>(`/students/upload/${examId}`, {
      method: 'POST',
      body: fd,
    });
  },
  deleteMany: (ids: (string | number)[]) =>
    request<any>('/students', {
      method: 'DELETE',
      body: JSON.stringify({ ids }),
    }),
  delete: (id: string | number) =>
    request<any>(`/students/${id}`, {
      method: 'DELETE',
    }),
};

// ─── Questions ────────────────────────────────────────────────────────────────
export const questionApi = {
  list: (examId: string | number) => request<any[]>(`/questions/${examId}`),
  create: (examId: string | number, data: any) =>
    request<any>(`/questions/${examId}`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  import: (examId: string | number, data: any) =>
    request<any>(`/questions/import/${examId}`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  update: (questionId: string | number, data: any) =>
    request<any>(`/questions/${questionId}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    }),
  delete: (questionId: string | number) =>
    request<any>(`/questions/${questionId}`, {
      method: 'DELETE',
    }),
};

// ─── AI Question Generator (RAG) ─────────────────────────────────────────────
export const aiApi = {
  generate: (examId: string | number, formData: FormData) =>
    request<any>(`/exams/${examId}/generate-questions`, {
      method: 'POST',
      body: formData,
    }),
  ragStatus: (examId: string | number) =>
    request<any>(`/exams/${examId}/rag/status`),
  listResources: (examId: string | number) =>
    request<any[]>(`/exams/${examId}/rag/resources`),
  indexResource: (examId: string | number, formData: FormData) =>
    request<any>(`/exams/${examId}/rag/resources`, {
      method: 'POST',
      body: formData,
    }),
  deleteResource: (examId: string | number, filename: string) =>
    request<any>(
      `/exams/${examId}/rag/resources/${encodeURIComponent(filename)}`,
      { method: 'DELETE' },
    ),
  clearChunks: (examId: string | number) =>
    request<any>(`/exams/${examId}/rag/chunks`, { method: 'DELETE' }),
};

// ─── AMC Workflow ─────────────────────────────────────────────────────────────
export const amcApi = {
  init: (examId: string | number, opts = {}, forceSync = false) =>
    request<any>(`/amc/${examId}/init`, {
      method: 'POST',
      body: JSON.stringify(withAsyncPayload(opts, forceSync)),
    }),
  prepare: (examId: string | number, forceSync = false) =>
    request<any>(`/amc/${examId}/prepare`, {
      method: 'POST',
      body: JSON.stringify(withAsyncPayload({}, forceSync)),
    }),
  print: (examId: string | number, opts = {}, forceSync = false) =>
    request<any>(`/amc/${examId}/print`, {
      method: 'POST',
      body: JSON.stringify(withAsyncPayload(opts, forceSync)),
    }),
  analyse: (examId: string | number, opts = {}, forceSync = false) =>
    request<any>(`/amc/${examId}/analyse`, {
      method: 'POST',
      body: JSON.stringify(withAsyncPayload(opts, forceSync)),
    }),
  note: (examId: string | number, forceSync = false) =>
    request<any>(`/amc/${examId}/note`, {
      method: 'POST',
      body: JSON.stringify(withAsyncPayload({}, forceSync)),
    }),
  associate: (examId: string | number, forceSync = false) =>
    request<any>(`/amc/${examId}/associate`, {
      method: 'POST',
      body: JSON.stringify(withAsyncPayload({}, forceSync)),
    }),
  export: (examId: string | number, fmt = 'ods', forceSync = false) =>
    request<any>(`/amc/${examId}/export?format=${fmt}`, {
      method: 'POST',
      body: JSON.stringify(withAsyncPayload({}, forceSync)),
    }),
  annotate: (examId: string | number, opts = {}, forceSync = false) =>
    request<any>(`/amc/${examId}/annotate`, {
      method: 'POST',
      body: JSON.stringify(withAsyncPayload(opts, forceSync)),
    }),
  report: (examId: string | number) => request<any>(`/amc/${examId}/report`),
  files: (examId: string | number) => request<any[]>(`/amc/${examId}/files`),
  downloadUrl: (examId: string | number, fname: string) =>
    `${BASE_URL}/amc/${encodeURIComponent(String(examId))}/download/${fname
      .split('/')
      .map(encodeURIComponent)
      .join('/')}`,
  jobStatus: (jobId: string | number) => request<any>(`/amc/jobs/${jobId}`),
  executionStatus: (executionId: string | number) =>
    request<any>(`/amc/executions/${executionId}`),
  retryBatch: (executionId: string | number, stage: string, batchKey: string) =>
    request<any>(
      `/amc/executions/${executionId}/batches/${encodeURIComponent(stage)}/${encodeURIComponent(batchKey)}/retry`,
      { method: 'POST' },
    ),
};

// ─── Scans ────────────────────────────────────────────────────────────────────
export const scanApi = {
  list: (examId: string | number) => request<any[]>(`/scans/${examId}`),
  upload: (examId: string | number, files: File[]) => {
    const fd = new FormData();
    files.forEach((f) => fd.append('scans', f));
    return request<any>(`/scans/upload/${examId}`, {
      method: 'POST',
      body: fd,
    });
  },
  uploadOne: (
    examId: string | number,
    file: File,
    {
      analyze = false,
      signal,
    }: { analyze?: boolean; signal?: AbortSignal } = {},
  ) => {
    const fd = new FormData();
    fd.append('scan', file);
    fd.append('analyze', analyze ? 'true' : 'false');
    return request<any>(`/scans/upload-one/${examId}`, {
      method: 'POST',
      body: fd,
      signal,
    });
  },
  validate: (scanId: string | number) =>
    request<any>(`/scans/validate/${scanId}`, { method: 'POST' }),
  previewUrl: (scanId: string | number) =>
    `${BASE_URL}/scans/preview/${scanId}`,
  delete: (scanId: string | number) =>
    request<any>(`/scans/${scanId}`, { method: 'DELETE' }),
  bulkStart: (
    examId: string | number,
    opts: { totalFiles: number; batchSize: number; analyze?: boolean },
  ) =>
    request<any>(`/scans/bulk/${examId}/start`, {
      method: 'POST',
      body: JSON.stringify(opts),
    }),
  bulkActive: (examId: string | number) =>
    request<any>(`/scans/bulk/${examId}/active`),
  bulkExecution: (examId: string | number, executionId: string | number) =>
    request<any>(`/scans/bulk/${examId}/execution/${executionId}`),
  bulkStop: (examId: string | number, executionId: string | number) =>
    request<any>(`/scans/bulk/${examId}/stop/${executionId}`, {
      method: 'POST',
    }),
  bulkUploadBatch: (
    examId: string | number,
    opts: {
      executionId: string | number;
      batchIndex: number;
      totalBatches: number;
      analyze?: boolean;
      files: File[];
      signal?: AbortSignal;
    },
  ) => {
    const fd = new FormData();
    fd.append('executionId', String(opts.executionId || ''));
    fd.append('batchIndex', String(opts.batchIndex ?? 0));
    fd.append('totalBatches', String(opts.totalBatches ?? 1));
    fd.append('analyze', opts.analyze ? 'true' : 'false');
    opts.files.forEach((f) => fd.append('scans', f));
    return request<any>(`/scans/bulk/${examId}/upload-batch`, {
      method: 'POST',
      body: fd,
      signal: opts.signal,
    });
  },
  bulkRetryBatch: (
    examId: string | number,
    executionId: string | number,
    batchIndex: number,
  ) =>
    request<any>(
      `/scans/bulk/${examId}/retry-batch/${executionId}/${batchIndex}`,
      { method: 'POST' },
    ),
};

// ─── Results ──────────────────────────────────────────────────────────────────
export const resultApi = {
  list: (examId: string | number) => request<any[]>(`/results/${examId}`),
  analytics: (examId: string | number, passScore = 10) =>
    request<any>(`/results/${examId}/analytics?pass_score=${passScore}`),
  correctedCopyUrl: (examId: string | number, copyNumber: string | number) => {
    const number = Number(copyNumber);
    if (!Number.isInteger(number) || number <= 0) return null;
    return `${BASE_URL}/amc/${encodeURIComponent(String(examId))}/download-corrected/${number}`;
  },
  missingPagePreviewUrl: (
    examId: string | number,
    {
      copyNumber,
      copySubnumber = 0,
      pageNumber,
    }: {
      copyNumber: number | string;
      copySubnumber?: number | string;
      pageNumber: number | string;
    },
  ) =>
    `${BASE_URL}/results/${examId}/missing-pages/preview?copy_number=${encodeURIComponent(copyNumber)}&copy_subnumber=${encodeURIComponent(copySubnumber || 0)}&page_number=${encodeURIComponent(pageNumber)}`,
  missingPagesPreviewUrl: (
    examId: string | number,
    {
      copyNumber,
      copySubnumber = 0,
      pageNumbers = [],
    }: {
      copyNumber: number | string;
      copySubnumber?: number | string;
      pageNumbers?: (number | string)[];
    },
  ) =>
    `${BASE_URL}/results/${examId}/missing-pages/preview?copy_number=${encodeURIComponent(copyNumber)}&copy_subnumber=${encodeURIComponent(copySubnumber || 0)}&page_numbers=${encodeURIComponent(pageNumbers.join(','))}`,
  reloadMissingPage: (
    examId: string | number,
    opts: {
      copyNumber: number | string;
      copySubnumber?: number | string;
      pageNumber: number | string;
      matricule?: string;
      file: File;
    },
  ) => {
    const fd = new FormData();
    fd.append('copy_number', String(opts.copyNumber));
    fd.append('copy_subnumber', String(opts.copySubnumber || 0));
    fd.append('page_number', String(opts.pageNumber));
    if (opts.matricule) fd.append('matricule', opts.matricule);
    fd.append('page', opts.file);
    return request<any>(`/results/${examId}/missing-pages/reload`, {
      method: 'POST',
      body: fd,
    });
  },
};

// ─── Numérisation ─────────────────────────────────────────────────────────────
export const scannerApi = {
  getSettings: () => request<any>('/scanner/settings'),
  updateSettings: (data: any) =>
    request<any>('/scanner/settings', {
      method: 'PUT',
      body: JSON.stringify(data),
    }),
  getStatus: () => request<any>('/scanner/status'),
  getCapabilities: () => request<any>('/scanner/capabilities'),
  scan: (opts: any) =>
    request<any>('/scanner/scan', {
      method: 'POST',
      body: JSON.stringify(opts),
    }),
  startBatch: (opts: any) =>
    request<any>('/scanner/batch', {
      method: 'POST',
      body: JSON.stringify(opts),
    }),
  getActiveBatch: () => request<any>('/scanner/batch/active'),
  getBatch: (jobId: string) =>
    request<any>(`/scanner/batch/${encodeURIComponent(jobId)}`),
  cancelBatch: (jobId: string) =>
    request<any>(`/scanner/batch/${encodeURIComponent(jobId)}/cancel`, {
      method: 'POST',
    }),
  getFiles: (folder?: string) =>
    request<any[]>(
      '/scanner/files' +
        (folder ? `?folder=${encodeURIComponent(folder)}` : ''),
    ),
  deleteFile: (rel: string) =>
    request<any>(`/scanner/files/${encodeURIComponent(rel)}`, {
      method: 'DELETE',
    }),
  createFolder: (name: string, parent?: string) =>
    request<any>('/scanner/folders', {
      method: 'POST',
      body: JSON.stringify({ name, parent }),
    }),
  deleteFolder: (folder: string) =>
    request<any>('/scanner/folders', {
      method: 'DELETE',
      body: JSON.stringify({ folder }),
    }),
  rename: (from: string, to: string) =>
    request<any>('/scanner/rename', {
      method: 'PATCH',
      body: JSON.stringify({ from, to }),
    }),
  fileDownloadUrl: (rel: string) =>
    `${BASE_URL}/scanner/files/download?path=${encodeURIComponent(rel)}`,
  filePreviewUrl: (rel: string) =>
    `${BASE_URL}/scanner/files/preview?path=${encodeURIComponent(rel)}`,
};
