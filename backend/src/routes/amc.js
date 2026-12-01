/**
 * AMC workflow routes
 *
 * POST /api/amc/:examId/init         – Init project dir + generate .txt source
 * POST /api/amc/:examId/prepare      – Compile LaTeX, produce exam.pdf
 * POST /api/amc/:examId/print        – Generate individual student copies
 * POST /api/amc/:examId/analyse      – OMR analysis of uploaded scans
 * POST /api/amc/:examId/note         – Compute scores
 * POST /api/amc/:examId/associate    – Associate students ↔ copies
 * POST /api/amc/:examId/export       – Export to ODS/CSV
 * POST /api/amc/:examId/annotate     – Generate annotated copies
 * GET  /api/amc/:examId/report       – Get project status / logs
 */
const router = require('express').Router();
const amcSvc = require('../services/amcService');
const path   = require('path');
const fs     = require('fs');
const {
  enqueueStageJob,
  getAsyncJobStatus,
  retryBatch,
} = require('../services/async/amcAsyncWorkflowService');
const {
  listExecutionJobs,
  listExecutionBatches,
} = require('../services/async/asyncJobService');

// ── helper: wrap AMC call, stream stdout/stderr in response ───────────────────
async function runStep(res, fn) {
  try {
    const result = await fn();
    res.json({ ok: true, ...result });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message, stderr: err.stderr });
  }
}

function parseBool(v, fallback = false) {
  if (v === undefined || v === null) return fallback;
  if (v === true || v === 1) return true;
  const s = String(v).trim().toLowerCase();
  if (['1', 'true', 'yes', 'y', 'on'].includes(s)) return true;
  if (['0', 'false', 'no', 'n', 'off'].includes(s)) return false;
  return fallback;
}

function shouldRunAsync(req, step) {
  const forceSync = parseBool(req.query.sync, false) || parseBool(req.body?.sync, false);
  if (forceSync) return false;

  const requestedAsync =
    parseBool(req.query.async, false) ||
    parseBool(req.body?.async, false);

  const defaultAsync = parseBool(process.env.AMC_ASYNC_BY_DEFAULT, false);
  const defaultAsyncSteps = String(
    process.env.AMC_ASYNC_STEPS || 'prepare,print,analyse,note,associate,annotate,export'
  )
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  if (requestedAsync) return true;
  if (defaultAsync && defaultAsyncSteps.includes(step)) return true;
  return false;
}

async function enqueueAndRespond(req, res, step, options = {}) {
  const examId = Number(req.params.examId);
  const queued = await enqueueStageJob({
    examId,
    step,
    options,
    requestedBy: 'api',
  });

  res.status(202).json({
    ok: true,
    async: true,
    examId,
    step,
    queueJobId: queued.queueJobId,
    executionId: queued.executionId,
    statusUrl: `/api/amc/jobs/${queued.queueJobId}`,
    executionUrl: `/api/amc/executions/${queued.executionId}`,
  });
}

router.post('/:examId/init', async (req, res) => {
  // If copy_mode is provided, persist it before initProject reads it
  if (req.body && req.body.copy_mode) {
    const { pool } = require('../db');
    const mode = req.body.copy_mode === 'anonymous' ? 'anonymous' : 'named';
    await pool.query('UPDATE exams SET copy_mode=$1 WHERE id=$2', [mode, req.params.examId]);
  }
  if (shouldRunAsync(req, 'init')) {
    return enqueueAndRespond(req, res, 'prepare', { copy_mode: req.body?.copy_mode });
  }
  await runStep(res, () => amcSvc.initProject(req.params.examId));
});

router.post('/:examId/prepare', async (req, res) => {
  if (shouldRunAsync(req, 'prepare')) {
    return enqueueAndRespond(req, res, 'prepare', {});
  }
  await runStep(res, () => amcSvc.prepareProject(req.params.examId));
});

router.post('/:examId/print', async (req, res) => {
  if (shouldRunAsync(req, 'print')) {
    return enqueueAndRespond(req, res, 'print', req.body || {});
  }
  await runStep(res, () => amcSvc.generateCopies(req.params.examId, req.body));
});

router.post('/:examId/analyse', async (req, res) => {
  if (shouldRunAsync(req, 'analyse')) {
    return enqueueAndRespond(req, res, 'analyse', req.body || {});
  }
  await runStep(res, () => amcSvc.analyseScan(req.params.examId));
});

router.post('/:examId/note', async (req, res) => {
  if (shouldRunAsync(req, 'note')) {
    return enqueueAndRespond(req, res, 'note', {});
  }
  await runStep(res, () => amcSvc.noteExam(req.params.examId));
});

router.post('/:examId/associate', async (req, res) => {
  if (shouldRunAsync(req, 'associate')) {
    return enqueueAndRespond(req, res, 'associate', {});
  }
  await runStep(res, () => amcSvc.associateStudents(req.params.examId));
});

router.post('/:examId/export', async (req, res) => {
  const format = req.query.format || 'ods';
  if (shouldRunAsync(req, 'export')) {
    return enqueueAndRespond(req, res, 'export', { format });
  }
  await runStep(res, () => amcSvc.exportResults(req.params.examId, format));
});

router.post('/:examId/annotate', async (req, res) => {
  if (shouldRunAsync(req, 'annotate')) {
    return enqueueAndRespond(req, res, 'annotate', req.body || {});
  }
  await runStep(res, () => amcSvc.annotate(req.params.examId));
});

router.get('/:examId/report', async (req, res) => {
  const report = await amcSvc.getReport(req.params.examId);
  res.json(report);
});

// ── Async status / control endpoints ─────────────────────────────────────────
router.get('/jobs/:jobId', async (req, res) => {
  const data = await getAsyncJobStatus(req.params.jobId);
  if (!data.db && data.queue?.exists === false) {
    return res.status(404).json({ error: 'Job not found' });
  }
  res.json(data);
});

router.get('/executions/:executionId', async (req, res) => {
  const [jobs, batches] = await Promise.all([
    listExecutionJobs(req.params.executionId),
    listExecutionBatches(req.params.executionId),
  ]);
  if (!jobs.length && !batches.length) {
    return res.status(404).json({ error: 'Execution not found' });
  }
  res.json({
    executionId: req.params.executionId,
    jobs,
    batches,
  });
});

router.post('/executions/:executionId/batches/:stage/:batchKey/retry', async (req, res) => {
  try {
    const result = await retryBatch({
      executionId: req.params.executionId,
      stage: req.params.stage,
      batchKey: req.params.batchKey,
    });
    res.json({ ok: true, ...result });
  } catch (err) {
    res.status(err.status || 500).json({ ok: false, error: err.message });
  }
});

// ── List generated project files (existence check) ────────────────────────────
router.get('/:examId/files', (req, res) => {
  const dir = amcSvc.projectDir(req.params.examId);

  const candidates = [
    { key: 'exam',       label: 'Sujet vierge',       icon: 'mdi-file-pdf-box',      color: 'blue',   path: 'exam.pdf',                          download: 'sujet.pdf' },
    { key: 'copies',     label: 'Copies personnalisées', icon: 'mdi-printer',          color: 'teal',   path: 'copies_merged.pdf',                 download: 'copies.pdf' },
    { key: 'corrige',    label: 'Corrigé',             icon: 'mdi-file-check',         color: 'green',  path: 'corrige.pdf',                       download: 'corrige.pdf' },
    { key: 'annotated',  label: 'Copies annotées',     icon: 'mdi-file-sign',          color: 'purple', path: 'annotated/all_corrected.pdf',       download: 'copies_annotees.pdf' },
    { key: 'resultsOds', label: 'Résultats ODS',       icon: 'mdi-microsoft-excel',    color: 'indigo', path: 'export/results.ods',                download: 'resultats.ods' },
    { key: 'resultsCsv', label: 'Résultats CSV',       icon: 'mdi-file-delimited',     color: 'indigo-lighten-2', path: 'export/results.csv',      download: 'resultats.csv' },
  ];

  const result = candidates.map(f => ({
    ...f,
    exists: fs.existsSync(require('path').join(dir, f.path)),
    url:    `/api/amc/${req.params.examId}/download/${f.path}`,
  }));

  res.json(result);
});

// ── Download one corrected copy by copy number ────────────────────────────────
router.get('/:examId/download-corrected/:copyNumber', (req, res) => {
  const dir = amcSvc.projectDir(req.params.examId);
  const annotatedDir = path.join(dir, 'annotated');
  const copyNumber = Number.parseInt(req.params.copyNumber, 10);

  if (!Number.isInteger(copyNumber) || copyNumber <= 0) {
    return res.status(400).json({ error: 'Invalid copy number' });
  }
  if (!fs.existsSync(annotatedDir)) {
    return res.status(404).json({ error: 'Annotated copies directory not found' });
  }

  const files = fs.readdirSync(annotatedDir)
    .filter((f) => f.endsWith('.pdf') && f !== 'all_corrected.pdf');

  const extractCopyNumber = (filename) => {
    const m = /-(\d+)\.pdf$/i.exec(filename);
    if (!m) return null;
    const n = Number.parseInt(m[1], 10);
    return Number.isInteger(n) ? n : null;
  };

  const matched = files.find((f) => extractCopyNumber(f) === copyNumber);
  if (!matched) {
    return res.status(404).json({ error: 'Corrected copy not found for this student' });
  }

  const filePath = path.join(annotatedDir, matched);
  res.download(filePath, matched);
});

// ── Download generated file ────────────────────────────────────────────────────
router.get('/:examId/download/*', (req, res) => {
  const dir      = amcSvc.projectDir(req.params.examId);
  const subPath  = req.params[0];                        // everything after /download/
  const filePath = path.join(dir, subPath);
  // Prevent path traversal outside project dir
  if (!filePath.startsWith(dir)) return res.status(403).json({ error: 'Forbidden' });
  if (!fs.existsSync(filePath))  return res.status(404).json({ error: 'File not found' });
  res.download(filePath);
});

module.exports = router;
