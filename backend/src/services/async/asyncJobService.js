const crypto = require('crypto');
const { pool } = require('../../db');

let asyncSchemaReadyPromise = null;

async function ensureAsyncSchema() {
  if (asyncSchemaReadyPromise) return asyncSchemaReadyPromise;

  asyncSchemaReadyPromise = (async () => {
    await pool.query(`CREATE TABLE IF NOT EXISTS jobs (
      id              BIGSERIAL PRIMARY KEY,
      queue_job_id    VARCHAR(120) UNIQUE,
      execution_id    VARCHAR(120) NOT NULL,
      exam_id         INTEGER NOT NULL REFERENCES exams(id) ON DELETE CASCADE,
      step            VARCHAR(40) NOT NULL,
      batch_key       VARCHAR(40),
      status          VARCHAR(20) NOT NULL DEFAULT 'queued',
      progress        INTEGER NOT NULL DEFAULT 0,
      payload         JSONB NOT NULL DEFAULT '{}'::jsonb,
      result          JSONB NOT NULL DEFAULT '{}'::jsonb,
      error_text      TEXT,
      attempts        INTEGER NOT NULL DEFAULT 0,
      queued_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      started_at      TIMESTAMPTZ,
      finished_at     TIMESTAMPTZ,
      created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )`);

    await pool.query(`CREATE TABLE IF NOT EXISTS job_logs (
      id              BIGSERIAL PRIMARY KEY,
      job_id          BIGINT NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
      level           VARCHAR(16) NOT NULL DEFAULT 'info',
      message         TEXT NOT NULL,
      meta            JSONB NOT NULL DEFAULT '{}'::jsonb,
      created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )`);

    await pool.query(`CREATE TABLE IF NOT EXISTS scan_batches (
      id              BIGSERIAL PRIMARY KEY,
      exam_id         INTEGER NOT NULL REFERENCES exams(id) ON DELETE CASCADE,
      execution_id    VARCHAR(120) NOT NULL,
      stage           VARCHAR(32) NOT NULL,
      batch_key       VARCHAR(40) NOT NULL,
      start_index     INTEGER NOT NULL,
      end_index       INTEGER NOT NULL,
      item_count      INTEGER NOT NULL,
      status          VARCHAR(20) NOT NULL DEFAULT 'queued',
      queue_job_id    VARCHAR(120),
      work_dir        VARCHAR(1024),
      output_dir      VARCHAR(1024),
      metrics         JSONB NOT NULL DEFAULT '{}'::jsonb,
      error_text      TEXT,
      started_at      TIMESTAMPTZ,
      finished_at     TIMESTAMPTZ,
      created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      UNIQUE(exam_id, execution_id, stage, batch_key)
    )`);

    await pool.query(`CREATE TABLE IF NOT EXISTS batch_results (
      id              BIGSERIAL PRIMARY KEY,
      exam_id         INTEGER NOT NULL REFERENCES exams(id) ON DELETE CASCADE,
      execution_id    VARCHAR(120) NOT NULL,
      stage           VARCHAR(32) NOT NULL,
      batch_key       VARCHAR(40) NOT NULL,
      metrics         JSONB NOT NULL DEFAULT '{}'::jsonb,
      artifacts       JSONB NOT NULL DEFAULT '{}'::jsonb,
      created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      UNIQUE(exam_id, execution_id, stage, batch_key)
    )`);

    await pool.query(`CREATE INDEX IF NOT EXISTS idx_jobs_exam_id ON jobs(exam_id)`);
    await pool.query(`CREATE INDEX IF NOT EXISTS idx_jobs_execution_id ON jobs(execution_id)`);
    await pool.query(`CREATE INDEX IF NOT EXISTS idx_jobs_status ON jobs(status)`);
    await pool.query(`CREATE INDEX IF NOT EXISTS idx_job_logs_job_id ON job_logs(job_id)`);
    await pool.query(`CREATE INDEX IF NOT EXISTS idx_scan_batches_execution_id ON scan_batches(execution_id)`);
    await pool.query(`CREATE INDEX IF NOT EXISTS idx_scan_batches_status ON scan_batches(status)`);
  })().catch((err) => {
    asyncSchemaReadyPromise = null;
    throw err;
  });

  return asyncSchemaReadyPromise;
}

function newExecutionId(examId, step) {
  const rand = crypto.randomBytes(6).toString('hex');
  return `exam${examId}-${step}-${Date.now()}-${rand}`;
}

async function createJobRecord({
  queueJobId,
  executionId,
  examId,
  step,
  batchKey = null,
  payload = {},
  status = 'queued',
}) {
  await ensureAsyncSchema();
  const r = await pool.query(
    `INSERT INTO jobs(queue_job_id, execution_id, exam_id, step, batch_key, payload, status)
     VALUES($1,$2,$3,$4,$5,$6::jsonb,$7)
     RETURNING *`,
    [queueJobId, executionId, examId, step, batchKey, JSON.stringify(payload || {}), status]
  );
  return r.rows[0];
}

async function updateJobByQueueId(queueJobId, fields = {}) {
  await ensureAsyncSchema();
  const allowed = {
    status: 'status',
    progress: 'progress',
    result: 'result',
    error_text: 'error_text',
    attempts: 'attempts',
    started_at: 'started_at',
    finished_at: 'finished_at',
  };

  const keys = Object.keys(fields).filter((k) => Object.prototype.hasOwnProperty.call(allowed, k));
  if (!keys.length) return null;

  const setSql = [];
  const values = [];
  keys.forEach((k, idx) => {
    if (k === 'result') {
      setSql.push(`${allowed[k]}=$${idx + 1}::jsonb`);
      values.push(JSON.stringify(fields[k] || {}));
    } else {
      setSql.push(`${allowed[k]}=$${idx + 1}`);
      values.push(fields[k]);
    }
  });

  values.push(queueJobId);

  const r = await pool.query(
    `UPDATE jobs
     SET ${setSql.join(', ')}, updated_at=NOW()
     WHERE queue_job_id=$${values.length}
     RETURNING *`,
    values
  );

  return r.rows[0] || null;
}

async function appendJobLogByQueueId(queueJobId, level, message, meta = {}) {
  await ensureAsyncSchema();
  const jr = await pool.query('SELECT id FROM jobs WHERE queue_job_id=$1', [queueJobId]);
  if (!jr.rows.length) return null;
  const jobId = jr.rows[0].id;
  const r = await pool.query(
    `INSERT INTO job_logs(job_id, level, message, meta)
     VALUES($1,$2,$3,$4::jsonb)
     RETURNING *`,
    [jobId, level || 'info', message || '', JSON.stringify(meta || {})]
  );
  return r.rows[0];
}

async function getJobByQueueId(queueJobId) {
  await ensureAsyncSchema();
  const r = await pool.query('SELECT * FROM jobs WHERE queue_job_id=$1', [queueJobId]);
  return r.rows[0] || null;
}

async function listExecutionJobs(executionId) {
  await ensureAsyncSchema();
  const r = await pool.query(
    `SELECT *
     FROM jobs
     WHERE execution_id=$1
     ORDER BY created_at ASC, id ASC`,
    [executionId]
  );
  return r.rows;
}

async function listJobLogs(queueJobId, limit = 200) {
  await ensureAsyncSchema();
  const r = await pool.query(
    `SELECT jl.*
     FROM job_logs jl
     JOIN jobs j ON j.id=jl.job_id
     WHERE j.queue_job_id=$1
     ORDER BY jl.id DESC
     LIMIT $2`,
    [queueJobId, Math.max(1, Math.min(limit, 5000))]
  );
  return r.rows.reverse();
}

async function upsertBatch({
  examId,
  executionId,
  stage,
  batchKey,
  startIndex,
  endIndex,
  itemCount,
  queueJobId = null,
  workDir = null,
  outputDir = null,
  status = 'queued',
}) {
  await ensureAsyncSchema();
  const r = await pool.query(
    `INSERT INTO scan_batches(
       exam_id, execution_id, stage, batch_key,
       start_index, end_index, item_count,
       queue_job_id, work_dir, output_dir, status
     )
     VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
     ON CONFLICT(exam_id, execution_id, stage, batch_key)
     DO UPDATE SET
       start_index=EXCLUDED.start_index,
       end_index=EXCLUDED.end_index,
       item_count=EXCLUDED.item_count,
       queue_job_id=COALESCE(EXCLUDED.queue_job_id, scan_batches.queue_job_id),
       work_dir=COALESCE(EXCLUDED.work_dir, scan_batches.work_dir),
       output_dir=COALESCE(EXCLUDED.output_dir, scan_batches.output_dir),
       status=EXCLUDED.status,
       updated_at=NOW()
     RETURNING *`,
    [
      examId,
      executionId,
      stage,
      batchKey,
      startIndex,
      endIndex,
      itemCount,
      queueJobId,
      workDir,
      outputDir,
      status,
    ]
  );
  return r.rows[0];
}

async function updateBatch({ executionId, stage, batchKey, fields = {} }) {
  await ensureAsyncSchema();
  const allowed = {
    status: 'status',
    queue_job_id: 'queue_job_id',
    metrics: 'metrics',
    error_text: 'error_text',
    started_at: 'started_at',
    finished_at: 'finished_at',
    work_dir: 'work_dir',
    output_dir: 'output_dir',
  };

  const keys = Object.keys(fields).filter((k) => Object.prototype.hasOwnProperty.call(allowed, k));
  if (!keys.length) return null;

  const setSql = [];
  const values = [];

  keys.forEach((k, idx) => {
    if (k === 'metrics') {
      setSql.push(`${allowed[k]}=$${idx + 1}::jsonb`);
      values.push(JSON.stringify(fields[k] || {}));
    } else {
      setSql.push(`${allowed[k]}=$${idx + 1}`);
      values.push(fields[k]);
    }
  });

  values.push(executionId);
  values.push(stage);
  values.push(batchKey);

  const r = await pool.query(
    `UPDATE scan_batches
     SET ${setSql.join(', ')}, updated_at=NOW()
     WHERE execution_id=$${values.length - 2}
       AND stage=$${values.length - 1}
       AND batch_key=$${values.length}
     RETURNING *`,
    values
  );

  return r.rows[0] || null;
}

async function listExecutionBatches(executionId) {
  await ensureAsyncSchema();
  const r = await pool.query(
    `SELECT *
     FROM scan_batches
     WHERE execution_id=$1
     ORDER BY stage, batch_key`,
    [executionId]
  );
  return r.rows;
}

async function upsertBatchResult({ examId, executionId, stage, batchKey, metrics = {}, artifacts = {} }) {
  await ensureAsyncSchema();
  const r = await pool.query(
    `INSERT INTO batch_results(exam_id, execution_id, stage, batch_key, metrics, artifacts)
     VALUES($1,$2,$3,$4,$5::jsonb,$6::jsonb)
     ON CONFLICT(exam_id, execution_id, stage, batch_key)
     DO UPDATE SET
       metrics=EXCLUDED.metrics,
       artifacts=EXCLUDED.artifacts,
       created_at=NOW()
     RETURNING *`,
    [examId, executionId, stage, batchKey, JSON.stringify(metrics || {}), JSON.stringify(artifacts || {})]
  );
  return r.rows[0];
}

module.exports = {
  ensureAsyncSchema,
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
};
