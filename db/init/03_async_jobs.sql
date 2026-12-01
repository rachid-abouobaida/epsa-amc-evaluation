-- ============================================================
-- Async AMC Workflow tables (Redis/BullMQ orchestration)
-- ============================================================

CREATE TABLE IF NOT EXISTS jobs (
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
);

CREATE INDEX IF NOT EXISTS idx_jobs_exam_id ON jobs(exam_id);
CREATE INDEX IF NOT EXISTS idx_jobs_execution_id ON jobs(execution_id);
CREATE INDEX IF NOT EXISTS idx_jobs_status ON jobs(status);
CREATE INDEX IF NOT EXISTS idx_jobs_step ON jobs(step);

CREATE TABLE IF NOT EXISTS job_logs (
    id              BIGSERIAL PRIMARY KEY,
    job_id          BIGINT NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
    level           VARCHAR(16) NOT NULL DEFAULT 'info',
    message         TEXT NOT NULL,
    meta            JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_job_logs_job_id ON job_logs(job_id);
CREATE INDEX IF NOT EXISTS idx_job_logs_created_at ON job_logs(created_at);

CREATE TABLE IF NOT EXISTS scan_batches (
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
);

CREATE INDEX IF NOT EXISTS idx_scan_batches_exam_id ON scan_batches(exam_id);
CREATE INDEX IF NOT EXISTS idx_scan_batches_execution_id ON scan_batches(execution_id);
CREATE INDEX IF NOT EXISTS idx_scan_batches_stage ON scan_batches(stage);
CREATE INDEX IF NOT EXISTS idx_scan_batches_status ON scan_batches(status);

CREATE TABLE IF NOT EXISTS batch_results (
    id              BIGSERIAL PRIMARY KEY,
    exam_id         INTEGER NOT NULL REFERENCES exams(id) ON DELETE CASCADE,
    execution_id    VARCHAR(120) NOT NULL,
    stage           VARCHAR(32) NOT NULL,
    batch_key       VARCHAR(40) NOT NULL,
    metrics         JSONB NOT NULL DEFAULT '{}'::jsonb,
    artifacts       JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE(exam_id, execution_id, stage, batch_key)
);

CREATE INDEX IF NOT EXISTS idx_batch_results_exam_id ON batch_results(exam_id);
CREATE INDEX IF NOT EXISTS idx_batch_results_execution_id ON batch_results(execution_id);

CREATE OR REPLACE FUNCTION update_timestamp_generic()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_jobs_updated ON jobs;
CREATE TRIGGER trg_jobs_updated
    BEFORE UPDATE ON jobs
    FOR EACH ROW EXECUTE FUNCTION update_timestamp_generic();

DROP TRIGGER IF EXISTS trg_scan_batches_updated ON scan_batches;
CREATE TRIGGER trg_scan_batches_updated
    BEFORE UPDATE ON scan_batches
    FOR EACH ROW EXECUTE FUNCTION update_timestamp_generic();
