const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');
const { promisify } = require('util');

const execFileAsync = promisify(execFile);

const { pool } = require('../../db');
const amcSvc = require('../amcService');
const {
  newExecutionId,
  createJobRecord,
  updateJobByQueueId,
  appendJobLogByQueueId,
  getJobByQueueId,
  listExecutionJobs,
  listJobLogs,
  upsertBatch,
  updateBatch,
  listExecutionBatches,
  upsertBatchResult,
} = require('./asyncJobService');
const {
  initExamTree,
  batchDir,
  scansDir,
  exportsDir,
  ensureDir,
  listFilesSafe,
} = require('./workflowStorageService');
const {
  amcStageQueue,
  amcBatchQueue,
  amcBatchQueueEvents,
  getQueueJobStatus,
} = require('../../queue/amcQueues');
const {
  DEFAULT_BATCH_SIZE,
  DEFAULT_SCAN_BATCH_SIZE,
} = require('../../queue/constants');

function nowIso() {
  return new Date().toISOString();
}

function chunkArray(list, size) {
  const n = Math.max(1, size);
  const out = [];
  for (let i = 0; i < list.length; i += n) {
    out.push(list.slice(i, i + n));
  }
  return out;
}

function batchKeyFromIndex(i) {
  return `batch_${String(i + 1).padStart(3, '0')}`;
}

async function run(cmd, args, cwd = undefined) {
  const { stdout, stderr } = await execFileAsync(cmd, args, {
    cwd,
    maxBuffer: 64 * 1024 * 1024,
    env: process.env,
  });
  return { stdout: stdout || '', stderr: stderr || '' };
}

async function logJob(queueJobId, level, message, meta = {}) {
  await appendJobLogByQueueId(queueJobId, level, message, meta).catch(() => {});
}

async function enqueueStageJob({ examId, step, options = {}, requestedBy = 'api' }) {
  const executionId = newExecutionId(examId, step);
  const queueJobId = `${executionId}-stage`;

  const job = await amcStageQueue.add(
    `stage.${step}`,
    {
      examId: Number(examId),
      step,
      options,
      executionId,
      requestedBy,
      queuedAt: nowIso(),
    },
    {
      jobId: queueJobId,
    }
  );

  await createJobRecord({
    queueJobId: job.id,
    executionId,
    examId: Number(examId),
    step,
    payload: {
      options,
      requestedBy,
    },
    status: 'queued',
  });

  return {
    queueJobId: job.id,
    executionId,
  };
}

async function getAsyncJobStatus(queueJobId) {
  const dbJob = await getJobByQueueId(queueJobId);
  const queueState = await getQueueJobStatus(amcStageQueue, 'stage', queueJobId);
  const logs = await listJobLogs(queueJobId, 300);

  let execution = null;
  let batches = [];
  if (dbJob?.execution_id) {
    execution = await listExecutionJobs(dbJob.execution_id);
    batches = await listExecutionBatches(dbJob.execution_id);
  }

  return {
    db: dbJob,
    queue: queueState,
    execution,
    batches,
    logs,
  };
}

async function processStageJob(job) {
  const { examId, step, options = {}, executionId } = job.data || {};
  const queueJobId = job.id;

  await updateJobByQueueId(queueJobId, {
    status: 'running',
    started_at: nowIso(),
    attempts: job.attemptsMade,
    progress: 1,
  });
  await logJob(queueJobId, 'info', `Stage ${step} démarré`, { examId, executionId });

  await job.updateProgress({ stage: step, percent: 1, message: 'started' });

  const t0 = Date.now();
  try {
    let result;
    if (step === 'prepare') result = await stagePrepare(job, examId, executionId, options);
    else if (step === 'print') result = await stagePrint(job, examId, executionId, options);
    else if (step === 'analyse') result = await stageAnalyse(job, examId, executionId, options);
    else if (step === 'note') result = await stageNote(job, examId, executionId, options);
    else if (step === 'associate') result = await stageAssociate(job, examId, executionId, options);
    else if (step === 'annotate') result = await stageAnnotate(job, examId, executionId, options);
    else if (step === 'export') result = await stageExport(job, examId, executionId, options);
    else throw new Error(`Étape non supportée: ${step}`);

    const durationMs = Date.now() - t0;
    await updateJobByQueueId(queueJobId, {
      status: 'completed',
      progress: 100,
      result: { ...(result || {}), durationMs },
      finished_at: nowIso(),
    });
    await logJob(queueJobId, 'info', `Stage ${step} terminé`, { durationMs });
    await job.updateProgress({ stage: step, percent: 100, message: 'completed' });
    return { ok: true, step, durationMs, ...(result || {}) };
  } catch (err) {
    await updateJobByQueueId(queueJobId, {
      status: 'failed',
      error_text: err.message,
      finished_at: nowIso(),
    });
    await logJob(queueJobId, 'error', `Stage ${step} échoué`, { error: err.message });
    throw err;
  }
}

async function stagePrepare(job, examId) {
  await job.updateProgress({ stage: 'prepare', percent: 10, message: 'amc.prepare' });
  const r = await amcSvc.prepareProject(examId);
  return { prepare: { ok: true, stdout: r.stdout || '', stderr: r.stderr || '' } };
}

async function stagePrint(job, examId, executionId, options) {
  const copyMode = options.copy_mode === 'anonymous' ? 'anonymous' : 'named';
  await job.updateProgress({ stage: 'print', percent: 15, message: 'amc.print' });

  const printResult = await amcSvc.generateCopies(examId, { copy_mode: copyMode });

  const tree = initExamTree(examId);
  const outDir = ensureDir(path.join(exportsDir(examId), 'print_batches'));
  const copiesDir = path.join(amcSvc.projectDir(examId), 'copies');

  const allPdfFiles = listFilesSafe(copiesDir, ['.pdf'])
    .filter((f) => !/^copy-\d{4}\.pdf$/i.test(f) || /_stamped\.pdf$/i.test(f))
    .filter((f) => !/^copy-\d{4}\.pdf$/i.test(f) || copyMode === 'named')
    .map((f) => path.join(copiesDir, f));

  const files = allPdfFiles.length
    ? allPdfFiles
    : [path.join(amcSvc.projectDir(examId), copyMode === 'anonymous' ? 'exam.pdf' : 'copies_merged.pdf')]
      .filter((p) => fs.existsSync(p));

  const batchSize = Math.max(1, Number(options.batch_size || DEFAULT_BATCH_SIZE));
  const batches = chunkArray(files, batchSize);

  const artifacts = [];
  for (let i = 0; i < batches.length; i++) {
    const batchKey = batchKeyFromIndex(i);
    const outputPdf = path.join(outDir, `${batchKey}.pdf`);

    await upsertBatch({
      examId,
      executionId,
      stage: 'print',
      batchKey,
      startIndex: i * batchSize + 1,
      endIndex: i * batchSize + batches[i].length,
      itemCount: batches[i].length,
      outputDir: outDir,
      status: 'running',
    });

    if (batches[i].length === 1) {
      fs.copyFileSync(batches[i][0], outputPdf);
    } else {
      await run('qpdf', ['--empty', '--pages', ...batches[i], '--', outputPdf]);
    }

    await updateBatch({
      executionId,
      stage: 'print',
      batchKey,
      fields: {
        status: 'completed',
        metrics: { count: batches[i].length },
        output_dir: outDir,
        started_at: nowIso(),
        finished_at: nowIso(),
      },
    });

    await upsertBatchResult({
      examId,
      executionId,
      stage: 'print',
      batchKey,
      metrics: { count: batches[i].length },
      artifacts: { outputPdf },
    });

    artifacts.push({ batchKey, outputPdf, count: batches[i].length });
    await job.updateProgress({
      stage: 'print',
      percent: Math.round(20 + ((i + 1) / Math.max(1, batches.length)) * 80),
      message: `batch ${i + 1}/${batches.length}`,
    });
  }

  return {
    print: printResult,
    batchOutputs: artifacts,
    storage: tree,
  };
}

async function convertScanFile(inputPath, outputDir, density = 300) {
  const ext = path.extname(inputPath).toLowerCase();
  const base = path.basename(inputPath, ext).replace(/[^a-zA-Z0-9_-]/g, '_');

  if (ext === '.pdf') {
    const prefix = path.join(outputDir, `${base}`);
    await run('pdftoppm', ['-r', String(density), '-png', inputPath, prefix]);
    const created = listFilesSafe(outputDir, ['.png'])
      .filter((f) => f.startsWith(`${base}-`))
      .map((f) => path.join(outputDir, f));
    return created;
  }

  if (['.jpg', '.jpeg', '.png', '.tif', '.tiff'].includes(ext)) {
    const target = path.join(outputDir, `${base}${ext}`);
    fs.copyFileSync(inputPath, target);
    return [target];
  }

  return [];
}

async function stageAnalyse(job, examId, executionId, options) {
  const projectDir = amcSvc.projectDir(examId);
  const srcScansDir = path.join(projectDir, 'scans');
  const rawFiles = listFilesSafe(srcScansDir)
    .filter((f) => /\.(pdf|jpg|jpeg|png|tif|tiff)$/i.test(f))
    .map((f) => path.join(srcScansDir, f));

  if (!rawFiles.length) {
    throw new Error('Aucun scan disponible pour analyse.');
  }

  const tree = initExamTree(examId);
  const asyncScansDir = ensureDir(path.join(scansDir(examId), executionId));

  const batchSize = Math.max(1, Number(options.scan_batch_size || DEFAULT_SCAN_BATCH_SIZE));
  const batches = chunkArray(rawFiles, batchSize);

  const density = Math.max(72, Number(options.scan_density || 300));
  const childJobs = [];

  for (let i = 0; i < batches.length; i++) {
    const batchKey = batchKeyFromIndex(i);
    const workDir = ensureDir(batchDir(examId, batchKey));
    const outDir = ensureDir(path.join(workDir, 'scan_images'));

    const child = await amcBatchQueue.add(
      'batch.convertScans',
      {
        examId,
        executionId,
        stage: 'analyse',
        batchKey,
        files: batches[i],
        outputDir: outDir,
        density,
      },
      {
        jobId: `${executionId}-analyse-${batchKey}`,
      }
    );

    await upsertBatch({
      examId,
      executionId,
      stage: 'analyse',
      batchKey,
      startIndex: i * batchSize + 1,
      endIndex: i * batchSize + batches[i].length,
      itemCount: batches[i].length,
      queueJobId: child.id,
      workDir,
      outputDir: outDir,
      status: 'queued',
    });

    childJobs.push(child);
  }

  const convertedByBatch = await Promise.all(
    childJobs.map((child) => child.waitUntilFinished(amcBatchQueueEvents, 24 * 3600 * 1000))
  );

  const convertedFiles = convertedByBatch
    .flatMap((x) => (Array.isArray(x?.files) ? x.files : []))
    .filter((p) => typeof p === 'string' && fs.existsSync(p));

  if (!convertedFiles.length) {
    throw new Error('Conversion des scans vide: aucun fichier image produit.');
  }

  await job.updateProgress({ stage: 'analyse', percent: 80, message: 'amc.analyse' });

  const dataDir = path.join(projectDir, 'data');
  const crDir = path.join(projectDir, 'cr');
  ensureDir(crDir);

  // Analyse par lots, séquentielle pour éviter les conflits SQLite AMC.
  for (let i = 0; i < convertedByBatch.length; i++) {
    const batch = convertedByBatch[i];
    const files = Array.isArray(batch.files) ? batch.files : [];
    if (!files.length) continue;

    await updateBatch({
      executionId,
      stage: 'analyse',
      batchKey: batch.batchKey,
      fields: { status: 'running', started_at: nowIso() },
    });

    await run('auto-multiple-choice', [
      'analyse',
      '--projet', projectDir,
      '--data', dataDir,
      '--cr', crDir,
      '--tol-marque', '0.2,0.2',
      '--n-procs', '0',
      '--progression-id', `analyse-${batch.batchKey}`,
      ...files,
    ], projectDir);

    await updateBatch({
      executionId,
      stage: 'analyse',
      batchKey: batch.batchKey,
      fields: {
        status: 'completed',
        metrics: { images: files.length },
        finished_at: nowIso(),
      },
    });

    await upsertBatchResult({
      examId,
      executionId,
      stage: 'analyse',
      batchKey: batch.batchKey,
      metrics: { images: files.length },
      artifacts: { imagesDir: batch.outputDir },
    });

    await job.updateProgress({
      stage: 'analyse',
      percent: Math.round(80 + ((i + 1) / Math.max(1, convertedByBatch.length)) * 20),
      message: `analyse batch ${i + 1}/${convertedByBatch.length}`,
    });
  }

  return {
    analyse: {
      ok: true,
      rawScans: rawFiles.length,
      convertedImages: convertedFiles.length,
    },
    storage: tree,
  };
}

async function stageNote(job, examId) {
  await job.updateProgress({ stage: 'note', percent: 20, message: 'amc.note' });
  const r = await amcSvc.noteExam(examId);
  return { note: { ok: true, stdout: r.stdout || '', stderr: r.stderr || '' } };
}

async function stageAssociate(job, examId) {
  await job.updateProgress({ stage: 'associate', percent: 20, message: 'amc.associate' });
  const r = await amcSvc.associateStudents(examId);
  return { associate: r };
}

async function stageAnnotate(job, examId, executionId, options) {
  await job.updateProgress({ stage: 'annotate', percent: 20, message: 'amc.annotate' });
  const r = await amcSvc.annotate(examId);

  const batchSize = Math.max(1, Number(options.batch_size || DEFAULT_BATCH_SIZE));
  const sourceDir = path.join(amcSvc.projectDir(examId), 'annotated');
  const files = listFilesSafe(sourceDir, ['.pdf'])
    .filter((f) => f !== 'all_corrected.pdf')
    .map((f) => path.join(sourceDir, f));

  const outDir = ensureDir(path.join(exportsDir(examId), 'annotate_batches'));
  const batches = chunkArray(files, batchSize);
  const outputs = [];

  for (let i = 0; i < batches.length; i++) {
    const batchKey = batchKeyFromIndex(i);
    const outPdf = path.join(outDir, `${batchKey}.pdf`);

    await upsertBatch({
      examId,
      executionId,
      stage: 'annotate',
      batchKey,
      startIndex: i * batchSize + 1,
      endIndex: i * batchSize + batches[i].length,
      itemCount: batches[i].length,
      outputDir: outDir,
      status: 'running',
    });

    if (batches[i].length === 1) {
      fs.copyFileSync(batches[i][0], outPdf);
    } else {
      await run('qpdf', ['--empty', '--pages', ...batches[i], '--', outPdf]);
    }

    await updateBatch({
      executionId,
      stage: 'annotate',
      batchKey,
      fields: {
        status: 'completed',
        metrics: { count: batches[i].length },
        finished_at: nowIso(),
      },
    });

    await upsertBatchResult({
      examId,
      executionId,
      stage: 'annotate',
      batchKey,
      metrics: { count: batches[i].length },
      artifacts: { outputPdf: outPdf },
    });

    outputs.push({ batchKey, outputPdf: outPdf, count: batches[i].length });
    await job.updateProgress({
      stage: 'annotate',
      percent: Math.round(20 + ((i + 1) / Math.max(1, batches.length)) * 80),
      message: `batch ${i + 1}/${batches.length}`,
    });
  }

  return {
    annotate: r,
    batchOutputs: outputs,
  };
}

async function stageExport(job, examId, _executionId, options) {
  const formats = Array.isArray(options.formats) && options.formats.length
    ? options.formats
    : [options.format || 'ods'];

  const outputs = [];
  for (const fmt of formats) {
    await job.updateProgress({ stage: 'export', percent: 30, message: `amc.export.${fmt}` });
    const r = await amcSvc.exportResults(examId, fmt);
    outputs.push({ format: fmt, output: r.output || null });
  }

  return { export: outputs };
}

async function processBatchJob(job) {
  const { examId, executionId, stage, batchKey, files = [], outputDir, density = 300 } = job.data || {};

  if (job.name === 'batch.convertScans') {
    await updateBatch({
      executionId,
      stage,
      batchKey,
      fields: {
        status: 'running',
        started_at: nowIso(),
      },
    });

    const produced = [];
    for (let i = 0; i < files.length; i++) {
      const out = await convertScanFile(files[i], outputDir, density);
      produced.push(...out);
      await job.updateProgress(Math.round(((i + 1) / Math.max(1, files.length)) * 100));
    }

    // Also copy to execution-level scan dir for easier browsing/debug.
    const globalScanDir = ensureDir(path.join(scansDir(examId), executionId));
    for (const img of produced) {
      const name = path.basename(img);
      const target = path.join(globalScanDir, `${batchKey}-${name}`);
      if (!fs.existsSync(target)) fs.copyFileSync(img, target);
    }

    await updateBatch({
      executionId,
      stage,
      batchKey,
      fields: {
        status: 'completed',
        metrics: { converted: produced.length },
        finished_at: nowIso(),
      },
    });

    return {
      ok: true,
      stage,
      batchKey,
      outputDir,
      files: produced,
    };
  }

  throw new Error(`Type de batch non supporté: ${job.name}`);
}

async function retryBatch({ executionId, stage, batchKey }) {
  const b = await pool.query(
    `SELECT * FROM scan_batches WHERE execution_id=$1 AND stage=$2 AND batch_key=$3`,
    [executionId, stage, batchKey]
  );
  if (!b.rows.length) {
    throw Object.assign(new Error('Batch introuvable'), { status: 404 });
  }

  const row = b.rows[0];
  if (stage !== 'analyse') {
    throw Object.assign(new Error('Retry batch disponible uniquement pour stage=analyse dans cette version'), { status: 400 });
  }

  const files = listFilesSafe(row.output_dir || '', ['.png', '.jpg', '.jpeg', '.tif', '.tiff'])
    .map((f) => path.join(row.output_dir, f));

  if (!files.length) {
    throw Object.assign(new Error('Aucun fichier de scan converti trouvé pour ce batch'), { status: 400 });
  }

  const projectDir = amcSvc.projectDir(row.exam_id);
  const dataDir = path.join(projectDir, 'data');
  const crDir = path.join(projectDir, 'cr');

  await updateBatch({
    executionId,
    stage,
    batchKey,
    fields: { status: 'running', started_at: nowIso(), error_text: null },
  });

  await run('auto-multiple-choice', [
    'analyse',
    '--projet', projectDir,
    '--data', dataDir,
    '--cr', crDir,
    '--tol-marque', '0.2,0.2',
    '--n-procs', '0',
    '--progression-id', `analyse-retry-${batchKey}`,
    ...files,
  ], projectDir);

  await updateBatch({
    executionId,
    stage,
    batchKey,
    fields: { status: 'completed', finished_at: nowIso() },
  });

  return { ok: true, executionId, stage, batchKey, files: files.length };
}

module.exports = {
  enqueueStageJob,
  getAsyncJobStatus,
  processStageJob,
  processBatchJob,
  retryBatch,
};
