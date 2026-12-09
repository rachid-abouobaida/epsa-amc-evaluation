/**
 * POST /api/scans/upload/:examId  – Upload scan images/PDFs
 * POST /api/scans/upload-one/:examId – Single file upload with progress
 * POST /api/scans/validate/:scanId   – (Re)valider un scan via IA
 * GET  /api/scans/:examId         – List uploaded scans
 * DELETE /api/scans/:scanId       – Delete a scan
 */
const router = require('express').Router();
const multer = require('multer');
const path   = require('path');
const fs     = require('fs');
const crypto = require('crypto');
const { pool } = require('../db');
const { validateScan } = require('../services/scanValidationService');
const {
  startExecution,
  getExecution,
  getActiveExecution,
  setMeta,
  getBatch,
  setBatch,
  markStopped,
} = require('../services/scanBulkStateService');

const AMC_PROJECTS_DIR = process.env.AMC_PROJECTS_DIR || '/amc-projects';
const ensuredScanDirs = new Set();
const SCAN_VALIDATION_CONCURRENCY = Math.max(
  1,
  parseInt(process.env.SCAN_VALIDATION_CONCURRENCY || '1', 10) || 1
);

function parseBoolean(value, defaultValue = false) {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'number') return value !== 0;
  if (typeof value !== 'string') return defaultValue;
  const normalized = value.trim().toLowerCase();
  if (['true', '1', 'yes', 'on'].includes(normalized)) return true;
  if (['false', '0', 'no', 'off'].includes(normalized)) return false;
  return defaultValue;
}

function nowNs() {
  return process.hrtime.bigint();
}

function nsToMs(startNs, endNs) {
  return Number(endNs - startNs) / 1e6;
}

function formatDuration(ms) {
  return Number.isFinite(ms) ? ms.toFixed(2) : '0.00';
}

function metric(name, durationMs, description) {
  return `${name};dur=${formatDuration(durationMs)};desc="${description}"`;
}

function ensureExamScansDir(examId) {
  const dir = path.join(AMC_PROJECTS_DIR, `exam_${examId}`, 'scans');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function ensureExamScansTmpDir(examId) {
  const dir = path.join(AMC_PROJECTS_DIR, `exam_${examId}`, 'scans_tmp');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function safeStoredFilename(originalName = '') {
  const ext = path.extname(String(originalName)).toLowerCase();
  const suffix = crypto.randomBytes(4).toString('hex');
  return `${Date.now()}-${suffix}-scan${ext}`;
}

// Disk storage: save into <project>/scans/
const storage = multer.diskStorage({
  destination(req, _file, cb) {
    const dir = path.join(AMC_PROJECTS_DIR, `exam_${req.params.examId}`, 'scans');
    if (ensuredScanDirs.has(dir)) return cb(null, dir);
    fs.mkdir(dir, { recursive: true }, (err) => {
      if (err) return cb(err);
      ensuredScanDirs.add(dir);
      cb(null, dir);
    });
  },
  filename(_req, file, cb) {
    const ext    = path.extname(file.originalname).toLowerCase()
    const suffix = crypto.randomBytes(4).toString('hex')
    const safe   = `${Date.now()}-${suffix}-scan${ext}`
    cb(null, safe);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 50 * 1024 * 1024 }, // 50 MB per file
  fileFilter(_req, file, cb) {
    const allowed = ['.pdf', '.jpg', '.jpeg', '.png', '.tif', '.tiff'];
    const ext = path.extname(file.originalname).toLowerCase();
    if (allowed.includes(ext)) return cb(null, true);
    cb(new Error(`File type not allowed: ${ext}`));
  },
});

const bulkStorage = multer.diskStorage({
  destination(req, _file, cb) {
    try {
      const dir = ensureExamScansTmpDir(req.params.examId);
      cb(null, dir);
    } catch (err) {
      cb(err);
    }
  },
  filename(_req, file, cb) {
    cb(null, safeStoredFilename(file.originalname));
  },
});

const uploadBulk = multer({
  storage: bulkStorage,
  limits: { fileSize: 50 * 1024 * 1024 },
  fileFilter(_req, file, cb) {
    const allowed = ['.pdf', '.jpg', '.jpeg', '.png', '.tif', '.tiff'];
    const ext = path.extname(file.originalname).toLowerCase();
    if (allowed.includes(ext)) return cb(null, true);
    cb(new Error(`File type not allowed: ${ext}`));
  },
});

// ── POST /api/scans/upload/:examId  (batch – legacy) ─────────────────────────
router.post('/upload/:examId', upload.array('scans', 100), async (req, res) => {
  const { examId } = req.params;

  const examCheck = await pool.query('SELECT id FROM exams WHERE id=$1', [examId]);
  if (!examCheck.rows.length) return res.status(404).json({ error: 'Exam not found' });

  if (!req.files || !req.files.length) {
    return res.status(400).json({ error: 'No scan files uploaded' });
  }

  const inserted = [];
  for (const f of req.files) {
    const r = await pool.query(
      `INSERT INTO scans(exam_id, filename, upload_path)
       VALUES($1,$2,$3) RETURNING *`,
      [examId, f.originalname, f.path]
    );
    inserted.push(r.rows[0]);
  }

  res.status(201).json({ count: inserted.length, scans: inserted });
});

// ── POST /api/scans/upload-one/:examId  (single file – per-file progress) ────
router.post(
  '/upload-one/:examId',
  (req, _res, next) => {
    req.uploadOneStartNs = nowNs();
    next();
  },
  upload.single('scan'),
  async (req, res) => {
    const { examId } = req.params;
    const analyzeRequested = parseBoolean(req.body?.analyze, false);
    const handlerStartNs = nowNs();

    if (!req.file) {
      return res.status(400).json({ error: 'No scan file provided' });
    }

    try {
      const initialValidationStatus = analyzeRequested ? 'validating' : 'skipped';
      const dbStartNs = nowNs();
      const r = await pool.query(
        `INSERT INTO scans(exam_id, filename, upload_path, validation_status)
         VALUES($1,$2,$3,$4) RETURNING *`,
        [examId, req.file.originalname, req.file.path, initialValidationStatus]
      );
      const dbEndNs = nowNs();

      const scan = r.rows[0];

      const enqueueStartNs = nowNs();
      if (analyzeRequested) {
        // Planifier la validation après la réponse HTTP pour minimiser la latence perçue.
        setImmediate(() => enqueueValidation(scan));
      }
      const enqueueEndNs = nowNs();

      const responseReadyNs = nowNs();
      const requestStartNs = req.uploadOneStartNs || handlerStartNs;
      const serverTiming = [
        metric('total', nsToMs(requestStartNs, responseReadyNs), 'total request'),
        metric('multer', nsToMs(requestStartNs, handlerStartNs), 'multipart parse + disk write'),
        metric('handler', nsToMs(handlerStartNs, responseReadyNs), 'route handler'),
        metric('db', nsToMs(dbStartNs, dbEndNs), 'db insert scan row'),
        metric('enqueue', nsToMs(enqueueStartNs, enqueueEndNs), 'schedule validation'),
      ].join(', ');

      res.setHeader('Server-Timing', serverTiming);
      res.status(201).json({ scan });
    } catch (err) {
      // exam_id inexistant (FK violation)
      if (err && err.code === '23503') {
        return res.status(404).json({ error: 'Exam not found' });
      }
      throw err;
    }
  }
);

// ── BULK upload state (Redis) ────────────────────────────────────────────────
router.get('/bulk/:examId/active', async (req, res) => {
  const execution = await getActiveExecution(req.params.examId);
  res.json({ execution: execution || null });
});

router.get('/bulk/:examId/execution/:executionId', async (req, res) => {
  const execution = await getExecution(req.params.examId, req.params.executionId);
  if (!execution) return res.status(404).json({ error: 'Bulk execution not found' });
  res.json({ execution });
});

router.post('/bulk/:examId/start', async (req, res) => {
  const examId = req.params.examId;
  const totalFiles = Math.max(0, Number(req.body?.totalFiles || 0));
  const requestedBatchSize = Math.max(1, Number(req.body?.batchSize || 50));
  const batchSize = Math.min(100, requestedBatchSize);
  const totalBatches = totalFiles > 0 ? Math.ceil(totalFiles / batchSize) : 0;
  const analyze = parseBoolean(req.body?.analyze, false);

  const examCheck = await pool.query('SELECT id FROM exams WHERE id=$1', [examId]);
  if (!examCheck.rows.length) return res.status(404).json({ error: 'Exam not found' });

  const meta = await startExecution({
    examId,
    totalFiles,
    batchSize,
    totalBatches,
    analyze,
  });

  const execution = await getExecution(examId, meta.executionId);
  res.status(201).json({ execution });
});

router.post('/bulk/:examId/stop/:executionId', async (req, res) => {
  const { examId, executionId } = req.params;
  const meta = await markStopped(examId, executionId);
  if (!meta) return res.status(404).json({ error: 'Bulk execution not found' });
  const execution = await getExecution(examId, executionId);
  res.json({ ok: true, execution });
});

router.post('/bulk/:examId/upload-batch', uploadBulk.array('scans', 100), async (req, res) => {
  const examId = req.params.examId;
  const executionId = String(req.body?.executionId || '').trim();
  const batchIndex = Math.max(0, Number(req.body?.batchIndex || 0));
  const totalBatches = Math.max(1, Number(req.body?.totalBatches || 1));
  const analyze = parseBoolean(req.body?.analyze, false);

  if (!executionId) {
    return res.status(400).json({ error: 'executionId is required' });
  }

  const meta = await getExecution(examId, executionId);
  if (!meta) {
    return res.status(404).json({ error: 'Bulk execution not found' });
  }
  if (meta.status === 'stopped') {
    return res.status(409).json({ error: 'Bulk execution is stopped' });
  }

  const files = Array.isArray(req.files) ? req.files : [];
  if (!files.length) {
    return res.status(400).json({ error: 'No scan files uploaded for this batch' });
  }

  const startedAt = Date.now();
  await setBatch(examId, executionId, batchIndex, {
    batchIndex,
    status: 'running',
    itemCount: files.length,
    doneCount: 0,
    failedCount: 0,
    startedAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    items: files.map((f) => ({
      filename: f.originalname,
      tempPath: f.path,
      storedFilename: path.basename(f.path),
      status: 'pending',
      error: null,
      scanId: null,
      uploadPath: null,
    })),
  });

  let currentBatch = await getBatch(examId, executionId, batchIndex);
  currentBatch = await processBatchItems({
    examId,
    batch: currentBatch,
    analyze,
    reuseExistingDone: false,
  });

  currentBatch.durationMs = Date.now() - startedAt;
  currentBatch.updatedAt = new Date().toISOString();
  await setBatch(examId, executionId, batchIndex, currentBatch);

  await setMeta(examId, executionId, {
    totalBatches,
    status: 'active',
  });

  let execution = await getExecution(examId, executionId);
  if (execution && execution.summary && execution.summary.doneBatches === execution.summary.totalBatches) {
    await setMeta(examId, executionId, {
      status: 'completed',
      finishedAt: new Date().toISOString(),
    });
    execution = await getExecution(examId, executionId);
  }
  res.json({ batch: currentBatch, execution });
});

router.post('/bulk/:examId/retry-batch/:executionId/:batchIndex', async (req, res) => {
  const { examId, executionId } = req.params;
  const batchIndex = Math.max(0, Number(req.params.batchIndex || 0));

  const execution = await getExecution(examId, executionId);
  if (!execution) return res.status(404).json({ error: 'Bulk execution not found' });

  let batch = await getBatch(examId, executionId, batchIndex);
  if (!batch) return res.status(404).json({ error: 'Batch not found' });
  if (!Array.isArray(batch.items) || !batch.items.length) {
    return res.status(400).json({ error: 'No retryable items in batch' });
  }

  batch.status = 'running';
  batch.updatedAt = new Date().toISOString();
  await setBatch(examId, executionId, batchIndex, batch);

  batch = await processBatchItems({
    examId,
    batch,
    analyze: parseBoolean(execution.analyze, false),
    reuseExistingDone: true,
  });
  batch.updatedAt = new Date().toISOString();
  await setBatch(examId, executionId, batchIndex, batch);

  let refreshed = await getExecution(examId, executionId);
  if (refreshed && refreshed.summary && refreshed.summary.doneBatches === refreshed.summary.totalBatches) {
    await setMeta(examId, executionId, {
      status: 'completed',
      finishedAt: new Date().toISOString(),
    });
    refreshed = await getExecution(examId, executionId);
  }
  res.json({ batch, execution: refreshed });
});

// ── POST /api/scans/validate/:scanId  (re-validation manuelle) ────────────────
router.post('/validate/:scanId', async (req, res) => {
  const r = await pool.query('SELECT * FROM scans WHERE id=$1', [req.params.scanId]);
  if (!r.rows.length) return res.status(404).json({ error: 'Scan not found' });

  const scan = r.rows[0];

  // Mettre en statut "validating" immédiatement
  await pool.query(
    `UPDATE scans SET validation_status='validating' WHERE id=$1`,
    [scan.id]
  );

  // Lancer la validation et attendre le résultat (appel synchrone pour la re-validation manuelle)
  const report = await validateScan(scan.upload_path);
  const status = report.valid ? 'valid' : 'invalid';

  await pool.query(
    `UPDATE scans
     SET validation_status  = $1,
         validation_score   = $2,
         validation_issues  = $3,
         validation_details = $4
     WHERE id = $5`,
    [
      status,
      report.score,
      JSON.stringify(report.issues),
      JSON.stringify(report.details),
      scan.id,
    ]
  );

  res.json({ scanId: scan.id, ...report, status });
});

// ── GET /api/scans/preview/:scanId  (servir le fichier image) ────────────────
router.get('/preview/:scanId', async (req, res) => {
  const r = await pool.query('SELECT * FROM scans WHERE id=$1', [req.params.scanId]);
  if (!r.rows.length) return res.status(404).json({ error: 'Scan not found' });

  const scan = r.rows[0];
  if (!fs.existsSync(scan.upload_path)) {
    return res.status(404).json({ error: 'File not found on disk' });
  }

  // Détecter le type MIME selon l'extension
  const ext = path.extname(scan.upload_path).toLowerCase();
  const mimeMap = {
    '.pdf':  'application/pdf',
    '.jpg':  'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.png':  'image/png',
    '.tif':  'image/tiff',
    '.tiff': 'image/tiff',
  };
  const contentType = mimeMap[ext] || 'application/octet-stream';

  res.setHeader('Content-Type', contentType);
  res.setHeader('Content-Disposition', `inline; filename="${scan.filename}"`);
  res.sendFile(scan.upload_path);
});

// ── GET /api/scans/:examId ────────────────────────────────────────────────────
router.get('/:examId', async (req, res) => {
  const r = await pool.query(
    `SELECT id, exam_id, filename, upload_path, uploaded_at, processed,
            validation_status, validation_score,
            validation_issues, validation_details
     FROM scans WHERE exam_id=$1 ORDER BY uploaded_at DESC`,
    [req.params.examId]
  );
  res.json(
    r.rows.map((row) => ({
      ...row,
      status: row.processed ? 'analyzed' : 'pending',
    }))
  );
});

// ── DELETE /api/scans/:scanId ─────────────────────────────────────────────────
router.delete('/:scanId', async (req, res) => {
  const r = await pool.query('SELECT * FROM scans WHERE id=$1', [req.params.scanId]);
  if (!r.rows.length) return res.status(404).json({ error: 'Scan not found' });

  const scan = r.rows[0];
  if (fs.existsSync(scan.upload_path)) {
    fs.unlinkSync(scan.upload_path);
  }

  await pool.query('DELETE FROM scans WHERE id=$1', [scan.id]);
  res.json({ deleted: scan.id });
});

module.exports = router;

// ── Helpers ───────────────────────────────────────────────────────────────────

async function processBatchItems({
  examId,
  batch,
  analyze = false,
  reuseExistingDone = true,
}) {
  const scansDir = ensureExamScansDir(examId);
  const items = Array.isArray(batch?.items) ? batch.items : [];
  const nextItems = [];

  for (const item of items) {
    const isDone = item.status === 'done' && item.scanId;
    if (reuseExistingDone && isDone) {
      nextItems.push(item);
      continue;
    }

    const tempPath = item.tempPath;
    if (!tempPath || !fs.existsSync(tempPath)) {
      nextItems.push({
        ...item,
        status: 'failed',
        error: item.error || 'Fichier temporaire introuvable',
      });
      continue;
    }

    let storedFilename = item.storedFilename || path.basename(tempPath) || safeStoredFilename(item.filename);
    try {
      const finalPath = path.join(scansDir, storedFilename);
      fs.copyFileSync(tempPath, finalPath);

      const validationStatus = analyze ? 'validating' : 'skipped';
      const r = await pool.query(
        `INSERT INTO scans(exam_id, filename, upload_path, validation_status)
         VALUES($1,$2,$3,$4) RETURNING *`,
        [examId, item.filename, finalPath, validationStatus]
      );
      const scan = r.rows[0];

      if (analyze) {
        setImmediate(() => enqueueValidation(scan));
      }

      nextItems.push({
        ...item,
        storedFilename,
        tempPath: null,
        uploadPath: finalPath,
        scanId: scan.id,
        status: 'done',
        error: null,
      });
      try { fs.unlinkSync(tempPath) } catch (_) {}
    } catch (err) {
      // Keep temp file for retry; cleanup orphan final target when possible.
      const orphan = path.join(scansDir, storedFilename);
      try { if (fs.existsSync(orphan)) fs.unlinkSync(orphan) } catch (_) {}
      nextItems.push({
        ...item,
        storedFilename,
        status: 'failed',
        error: err.message || 'Erreur upload batch',
      });
    }
  }

  const doneCount = nextItems.filter((it) => it.status === 'done').length;
  const failedCount = nextItems.filter((it) => it.status === 'failed').length;
  const status = failedCount > 0 ? 'failed' : 'done';

  return {
    ...batch,
    status,
    doneCount,
    failedCount,
    itemCount: nextItems.length,
    items: nextItems,
  };
}

const validationQueue = [];
let runningValidations = 0;

function enqueueValidation(scan) {
  validationQueue.push(scan);
  drainValidationQueue();
}

function drainValidationQueue() {
  while (runningValidations < SCAN_VALIDATION_CONCURRENCY && validationQueue.length) {
    const scan = validationQueue.shift();
    runningValidations++;

    processValidation(scan)
      .catch((err) => {
        console.warn(`[ScanValidator] scan #${scan?.id || '?'} validation failed:`, err.message);
      })
      .finally(() => {
        runningValidations--;
        drainValidationQueue();
      });
  }
}

/**
 * Lance la validation IA en arrière-plan et met à jour la DB.
 * Non bloquant — la réponse HTTP est déjà envoyée.
 */
async function processValidation(scan) {
  try {
    const report = await validateScan(scan.upload_path);
    const status = report.valid ? 'valid' : 'invalid';

    await pool.query(
      `UPDATE scans
       SET validation_status  = $1,
           validation_score   = $2,
           validation_issues  = $3,
           validation_details = $4
       WHERE id = $5`,
      [
        status,
        report.score,
        JSON.stringify(report.issues  || []),
        JSON.stringify(report.details || {}),
        scan.id,
      ]
    );

    console.log(`[ScanValidator] scan #${scan.id} → ${status} (score=${report.score})`);
  } catch (err) {
    await pool.query(
      `UPDATE scans SET validation_status='error' WHERE id=$1`,
      [scan.id]
    ).catch(() => {});
    throw err;
  }
}
