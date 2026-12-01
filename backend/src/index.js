require('dotenv').config();
require('express-async-errors');

const express = require('express');
const cors    = require('cors');
const helmet  = require('helmet');
const morgan  = require('morgan');
const path    = require('path');
const fs      = require('fs');

const { pool } = require('./db');

// ─── DB Migrations ─────────────────────────────────────────────────────────
pool.query(`ALTER TABLE exams ADD COLUMN IF NOT EXISTS assoc_key VARCHAR(80) DEFAULT 'matricule'`)
  .then(() => console.log('[DB] Migration: assoc_key OK'))
  .catch((e) => console.warn('[DB] Migration warning:', e.message));

pool.query(`ALTER TABLE exams ALTER COLUMN assoc_key SET DEFAULT 'matricule'`)
  .then(() => console.log('[DB] Migration: assoc_key default updated'))
  .catch((e) => console.warn('[DB] Migration warning:', e.message));

pool.query(`UPDATE exams SET assoc_key='matricule' WHERE assoc_key='code_massar'`)
  .then(() => console.log('[DB] Migration: assoc_key legacy values migrated'))
  .catch((e) => console.warn('[DB] Migration warning:', e.message));

pool.query(`ALTER TABLE exams ADD COLUMN IF NOT EXISTS copy_mode VARCHAR(20) DEFAULT 'named'`)
  .then(() => console.log('[DB] Migration: copy_mode OK'))
  .catch((e) => console.warn('[DB] Migration warning:', e.message));

pool.query(`ALTER TABLE exams ADD COLUMN IF NOT EXISTS students_sort_column VARCHAR(40) DEFAULT 'sort_order_index'`)
  .then(() => console.log('[DB] Migration: students_sort_column OK'))
  .catch((e) => console.warn('[DB] Migration warning:', e.message));

pool.query(`ALTER TABLE exams ADD COLUMN IF NOT EXISTS students_sort_direction VARCHAR(4) DEFAULT 'asc'`)
  .then(() => console.log('[DB] Migration: students_sort_direction OK'))
  .catch((e) => console.warn('[DB] Migration warning:', e.message));

pool.query(`UPDATE exams
            SET students_sort_column='sort_order_index'
            WHERE students_sort_column IS NULL
               OR students_sort_column=''
               OR students_sort_column NOT IN ('sort_order_index','sort_value','last_name','first_name','matricule','assoc_code')`)
  .then(() => console.log('[DB] Migration: students_sort_column values normalized'))
  .catch((e) => console.warn('[DB] Migration warning:', e.message));

pool.query(`UPDATE exams
            SET students_sort_direction='asc'
            WHERE students_sort_direction IS NULL
               OR students_sort_direction=''
               OR lower(students_sort_direction) NOT IN ('asc','desc')`)
  .then(() => console.log('[DB] Migration: students_sort_direction values normalized'))
  .catch((e) => console.warn('[DB] Migration warning:', e.message));

pool.query(`ALTER TABLE exams ALTER COLUMN students_sort_column SET DEFAULT 'sort_order_index'`)
  .then(() => console.log('[DB] Migration: students_sort_column default updated'))
  .catch((e) => console.warn('[DB] Migration warning:', e.message));

pool.query(`ALTER TABLE exams ALTER COLUMN students_sort_direction SET DEFAULT 'asc'`)
  .then(() => console.log('[DB] Migration: students_sort_direction default updated'))
  .catch((e) => console.warn('[DB] Migration warning:', e.message));

pool.query(`ALTER TABLE exams ADD COLUMN IF NOT EXISTS language VARCHAR(10) DEFAULT 'fr'`)
  .then(() => console.log('[DB] Migration: language column OK'))
  .catch((e) => console.warn('[DB] Migration warning:', e.message));

pool.query(`ALTER TABLE exams ADD COLUMN IF NOT EXISTS exam_date DATE`)
  .then(() => console.log('[DB] Migration: exam_date column OK'))
  .catch((e) => console.warn('[DB] Migration warning:', e.message));

pool.query(`ALTER TABLE exams ADD COLUMN IF NOT EXISTS duration_minutes INTEGER`)
  .then(() => console.log('[DB] Migration: duration_minutes column OK'))
  .catch((e) => console.warn('[DB] Migration warning:', e.message));

pool.query(`ALTER TABLE exams ADD COLUMN IF NOT EXISTS show_controllers_box BOOLEAN DEFAULT TRUE`)
  .then(() => console.log('[DB] Migration: show_controllers_box column OK'))
  .catch((e) => console.warn('[DB] Migration warning:', e.message));

pool.query(`ALTER TABLE exams ADD COLUMN IF NOT EXISTS page_margin_top_mm INTEGER DEFAULT 8`)
  .then(() => console.log('[DB] Migration: page_margin_top_mm column OK'))
  .catch((e) => console.warn('[DB] Migration warning:', e.message));

pool.query(`ALTER TABLE exams ADD COLUMN IF NOT EXISTS page_margin_bottom_mm INTEGER DEFAULT 10`)
  .then(() => console.log('[DB] Migration: page_margin_bottom_mm column OK'))
  .catch((e) => console.warn('[DB] Migration warning:', e.message));

pool.query(`ALTER TABLE exams ADD COLUMN IF NOT EXISTS page_margin_left_mm INTEGER DEFAULT 9`)
  .then(() => console.log('[DB] Migration: page_margin_left_mm column OK'))
  .catch((e) => console.warn('[DB] Migration warning:', e.message));

pool.query(`ALTER TABLE exams ADD COLUMN IF NOT EXISTS page_margin_right_mm INTEGER DEFAULT 9`)
  .then(() => console.log('[DB] Migration: page_margin_right_mm column OK'))
  .catch((e) => console.warn('[DB] Migration warning:', e.message));

pool.query(`ALTER TABLE exams ADD COLUMN IF NOT EXISTS question_columns SMALLINT DEFAULT 1`)
  .then(() => console.log('[DB] Migration: question_columns column OK'))
  .catch((e) => console.warn('[DB] Migration warning:', e.message));

pool.query(`ALTER TABLE exams ADD COLUMN IF NOT EXISTS show_question_column_separator BOOLEAN DEFAULT FALSE`)
  .then(() => console.log('[DB] Migration: show_question_column_separator column OK'))
  .catch((e) => console.warn('[DB] Migration warning:', e.message));

pool.query(`ALTER TABLE exams ADD COLUMN IF NOT EXISTS show_question_separator BOOLEAN DEFAULT FALSE`)
  .then(() => console.log('[DB] Migration: show_question_separator column OK'))
  .catch((e) => console.warn('[DB] Migration warning:', e.message));

pool.query(`ALTER TABLE exams ADD COLUMN IF NOT EXISTS shuffle_questions_and_choices BOOLEAN DEFAULT TRUE`)
  .then(() => console.log('[DB] Migration: shuffle_questions_and_choices column OK'))
  .catch((e) => console.warn('[DB] Migration warning:', e.message));

pool.query(`UPDATE exams
            SET show_controllers_box=TRUE
            WHERE show_controllers_box IS NULL`)
  .then(() => console.log('[DB] Migration: show_controllers_box values normalized'))
  .catch((e) => console.warn('[DB] Migration warning:', e.message));

pool.query(`UPDATE exams
            SET page_margin_top_mm=8
            WHERE page_margin_top_mm IS NULL OR page_margin_top_mm < 0`)
  .then(() => console.log('[DB] Migration: page_margin_top_mm values normalized'))
  .catch((e) => console.warn('[DB] Migration warning:', e.message));

pool.query(`UPDATE exams
            SET page_margin_bottom_mm=10
            WHERE page_margin_bottom_mm IS NULL OR page_margin_bottom_mm < 0`)
  .then(() => console.log('[DB] Migration: page_margin_bottom_mm values normalized'))
  .catch((e) => console.warn('[DB] Migration warning:', e.message));

pool.query(`UPDATE exams
            SET page_margin_left_mm=9
            WHERE page_margin_left_mm IS NULL OR page_margin_left_mm < 0`)
  .then(() => console.log('[DB] Migration: page_margin_left_mm values normalized'))
  .catch((e) => console.warn('[DB] Migration warning:', e.message));

pool.query(`UPDATE exams
            SET page_margin_right_mm=9
            WHERE page_margin_right_mm IS NULL OR page_margin_right_mm < 0`)
  .then(() => console.log('[DB] Migration: page_margin_right_mm values normalized'))
  .catch((e) => console.warn('[DB] Migration warning:', e.message));

pool.query(`UPDATE exams
            SET question_columns=1
            WHERE question_columns IS NULL OR question_columns < 1 OR question_columns > 3`)
  .then(() => console.log('[DB] Migration: question_columns values normalized'))
  .catch((e) => console.warn('[DB] Migration warning:', e.message));

pool.query(`UPDATE exams
            SET show_question_column_separator=FALSE
            WHERE show_question_column_separator IS NULL`)
  .then(() => console.log('[DB] Migration: show_question_column_separator values normalized'))
  .catch((e) => console.warn('[DB] Migration warning:', e.message));

pool.query(`UPDATE exams
            SET show_question_separator=FALSE
            WHERE show_question_separator IS NULL`)
  .then(() => console.log('[DB] Migration: show_question_separator values normalized'))
  .catch((e) => console.warn('[DB] Migration warning:', e.message));

pool.query(`UPDATE exams
            SET shuffle_questions_and_choices=TRUE
            WHERE shuffle_questions_and_choices IS NULL`)
  .then(() => console.log('[DB] Migration: shuffle_questions_and_choices values normalized'))
  .catch((e) => console.warn('[DB] Migration warning:', e.message));

pool.query(`UPDATE exams
            SET language='fr'
            WHERE language IS NULL
               OR language=''
               OR language NOT IN ('fr','ar')`)
  .then(() => console.log('[DB] Migration: language values normalized'))
  .catch((e) => console.warn('[DB] Migration warning:', e.message));

pool.query(`ALTER TABLE exams ALTER COLUMN language SET DEFAULT 'fr'`)
  .then(() => console.log('[DB] Migration: language default updated'))
  .catch((e) => console.warn('[DB] Migration warning:', e.message));

pool.query(`ALTER TABLE exams ALTER COLUMN language SET NOT NULL`)
  .then(() => console.log('[DB] Migration: language NOT NULL enforced'))
  .catch((e) => console.warn('[DB] Migration warning:', e.message));

pool.query(`ALTER TABLE questions ADD COLUMN IF NOT EXISTS answers_layout VARCHAR(20) DEFAULT 'vertical'`)
  .then(() => console.log('[DB] Migration: questions.answers_layout OK'))
  .catch((e) => console.warn('[DB] Migration warning:', e.message));

pool.query(`UPDATE questions
            SET answers_layout='vertical'
            WHERE answers_layout IS NULL
               OR answers_layout=''
               OR answers_layout NOT IN ('vertical','horizontal')`)
  .then(() => console.log('[DB] Migration: questions.answers_layout values normalized'))
  .catch((e) => console.warn('[DB] Migration warning:', e.message));

pool.query(`ALTER TABLE questions ALTER COLUMN answers_layout SET DEFAULT 'vertical'`)
  .then(() => console.log('[DB] Migration: questions.answers_layout default updated'))
  .catch((e) => console.warn('[DB] Migration warning:', e.message));

// assoc_code stores the value of whatever column was chosen as the association key
pool.query(`ALTER TABLE students ADD COLUMN IF NOT EXISTS assoc_code VARCHAR(120) DEFAULT ''`)
  .then(() => console.log('[DB] Migration: students.assoc_code OK'))
  .catch((e) => console.warn('[DB] Migration warning:', e.message));

pool.query(`ALTER TABLE students ADD COLUMN IF NOT EXISTS sort_value TEXT`)
  .then(() => console.log('[DB] Migration: students.sort_value OK'))
  .catch((e) => console.warn('[DB] Migration warning:', e.message));

pool.query(`ALTER TABLE students ADD COLUMN IF NOT EXISTS sort_order_index INTEGER`)
  .then(() => console.log('[DB] Migration: students.sort_order_index OK'))
  .catch((e) => console.warn('[DB] Migration warning:', e.message));

pool.query(`UPDATE students
            SET sort_order_index=id
            WHERE sort_order_index IS NULL OR sort_order_index <= 0`)
  .then(() => console.log('[DB] Migration: students.sort_order_index values normalized'))
  .catch((e) => console.warn('[DB] Migration warning:', e.message));

pool.query(`ALTER TABLE students ADD COLUMN IF NOT EXISTS matricule VARCHAR(40)`)
  .then(() => console.log('[DB] Migration: students.matricule OK'))
  .catch((e) => console.warn('[DB] Migration warning:', e.message));

pool.query(`ALTER TABLE students ALTER COLUMN massar_code DROP NOT NULL`)
  .then(() => console.log('[DB] Migration: students.massar_code made nullable'))
  .catch((e) => console.warn('[DB] Migration warning:', e.message));

pool.query(`DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint 
    WHERE conname = 'students_exam_id_matricule_key'
  ) THEN
    ALTER TABLE students ADD CONSTRAINT students_exam_id_matricule_key UNIQUE (exam_id, matricule);
  END IF;
END;
$$;`)
  .then(() => console.log('[DB] Migration: students unique constraint on matricule OK'))
  .catch((e) => console.warn('[DB] Migration warning:', e.message));

pool.query(`DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name='students' AND column_name='massar_code'
  ) THEN
    UPDATE students SET matricule=massar_code WHERE matricule IS NULL AND massar_code IS NOT NULL;
  END IF;
END;
$$;`)
  .then(() => console.log('[DB] Migration: students.matricule values migrated'))
  .catch((e) => console.warn('[DB] Migration warning:', e.message));

pool.query(`ALTER TABLE results ADD COLUMN IF NOT EXISTS matricule VARCHAR(40)`)
  .then(() => console.log('[DB] Migration: results.matricule OK'))
  .catch((e) => console.warn('[DB] Migration warning:', e.message));

pool.query(`DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name='results' AND column_name='massar_code'
  ) THEN
    UPDATE results SET matricule=massar_code WHERE matricule IS NULL AND massar_code IS NOT NULL;
  END IF;
END;
$$;`)
  .then(() => console.log('[DB] Migration: results.matricule values migrated'))
  .catch((e) => console.warn('[DB] Migration warning:', e.message));

// scan validation columns
pool.query(`ALTER TABLE scans ADD COLUMN IF NOT EXISTS validation_status  VARCHAR(20)  DEFAULT 'pending'`)
  .then(() => console.log('[DB] Migration: scans.validation_status OK'))
  .catch((e) => console.warn('[DB] Migration warning:', e.message));

pool.query(`ALTER TABLE scans ADD COLUMN IF NOT EXISTS validation_score   SMALLINT     DEFAULT NULL`)
  .then(() => console.log('[DB] Migration: scans.validation_score OK'))
  .catch((e) => console.warn('[DB] Migration warning:', e.message));

pool.query(`ALTER TABLE scans ADD COLUMN IF NOT EXISTS validation_issues  JSONB        DEFAULT '[]'`)
  .then(() => console.log('[DB] Migration: scans.validation_issues OK'))
  .catch((e) => console.warn('[DB] Migration warning:', e.message));

pool.query(`ALTER TABLE scans ADD COLUMN IF NOT EXISTS validation_details JSONB        DEFAULT '{}'`)
  .then(() => console.log('[DB] Migration: scans.validation_details OK'))
  .catch((e) => console.warn('[DB] Migration warning:', e.message));

// async workflow tables
pool.query(`CREATE TABLE IF NOT EXISTS jobs (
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
)`)
  .then(() => console.log('[DB] Migration: jobs table OK'))
  .catch((e) => console.warn('[DB] Migration warning:', e.message));

pool.query(`CREATE TABLE IF NOT EXISTS job_logs (
  id              BIGSERIAL PRIMARY KEY,
  job_id          BIGINT NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
  level           VARCHAR(16) NOT NULL DEFAULT 'info',
  message         TEXT NOT NULL,
  meta            JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
)`)
  .then(() => console.log('[DB] Migration: job_logs table OK'))
  .catch((e) => console.warn('[DB] Migration warning:', e.message));

pool.query(`CREATE TABLE IF NOT EXISTS scan_batches (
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
)`)
  .then(() => console.log('[DB] Migration: scan_batches table OK'))
  .catch((e) => console.warn('[DB] Migration warning:', e.message));

pool.query(`CREATE TABLE IF NOT EXISTS batch_results (
  id              BIGSERIAL PRIMARY KEY,
  exam_id         INTEGER NOT NULL REFERENCES exams(id) ON DELETE CASCADE,
  execution_id    VARCHAR(120) NOT NULL,
  stage           VARCHAR(32) NOT NULL,
  batch_key       VARCHAR(40) NOT NULL,
  metrics         JSONB NOT NULL DEFAULT '{}'::jsonb,
  artifacts       JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(exam_id, execution_id, stage, batch_key)
)`)
  .then(() => console.log('[DB] Migration: batch_results table OK'))
  .catch((e) => console.warn('[DB] Migration warning:', e.message));

pool.query(`CREATE INDEX IF NOT EXISTS idx_jobs_exam_id ON jobs(exam_id)`)
  .then(() => console.log('[DB] Migration: idx_jobs_exam_id OK'))
  .catch((e) => console.warn('[DB] Migration warning:', e.message));
pool.query(`CREATE INDEX IF NOT EXISTS idx_jobs_execution_id ON jobs(execution_id)`)
  .then(() => console.log('[DB] Migration: idx_jobs_execution_id OK'))
  .catch((e) => console.warn('[DB] Migration warning:', e.message));
pool.query(`CREATE INDEX IF NOT EXISTS idx_jobs_status ON jobs(status)`)
  .then(() => console.log('[DB] Migration: idx_jobs_status OK'))
  .catch((e) => console.warn('[DB] Migration warning:', e.message));
pool.query(`CREATE INDEX IF NOT EXISTS idx_job_logs_job_id ON job_logs(job_id)`)
  .then(() => console.log('[DB] Migration: idx_job_logs_job_id OK'))
  .catch((e) => console.warn('[DB] Migration warning:', e.message));
pool.query(`CREATE INDEX IF NOT EXISTS idx_scan_batches_execution_id ON scan_batches(execution_id)`)
  .then(() => console.log('[DB] Migration: idx_scan_batches_execution_id OK'))
  .catch((e) => console.warn('[DB] Migration warning:', e.message));
pool.query(`CREATE INDEX IF NOT EXISTS idx_scan_batches_status ON scan_batches(status)`)
  .then(() => console.log('[DB] Migration: idx_scan_batches_status OK'))
  .catch((e) => console.warn('[DB] Migration warning:', e.message));

// ─── Routers ──────────────────────────────────────────────────────────────────
const examsRouter     = require('./routes/exams');
const examPortableRouter = require('./routes/examPortable');
const studentsRouter  = require('./routes/students');
const questionsRouter = require('./routes/questions');
const amcRouter       = require('./routes/amc');
const scansRouter     = require('./routes/scans');
const resultsRouter   = require('./routes/results');
const aiQuestionsRouter = require('./routes/aiQuestions');
const scannerRouter   = require('./routes/scanner');

const app  = express();
const PORT = process.env.PORT || 4000;

// ─── Ensure upload / project directories exist ────────────────────────────────
const AMC_PROJECTS_DIR = process.env.AMC_PROJECTS_DIR || '/amc-projects';
const UPLOADS_DIR      = path.join(AMC_PROJECTS_DIR, 'uploads');
[AMC_PROJECTS_DIR, UPLOADS_DIR].forEach(d => {
  if (!fs.existsSync(d)) fs.mkdirSync(d, { recursive: true });
});

// ─── Middleware ───────────────────────────────────────────────────────────────
app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
app.use(cors());
app.use(morgan('dev'));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Serve generated PDFs / annotated copies as static files
app.use('/files', express.static(AMC_PROJECTS_DIR));

// ─── Routes ───────────────────────────────────────────────────────────────────
app.use('/api/exams',     examPortableRouter);
app.use('/api/exams',     examsRouter);
app.use('/api/students',  studentsRouter);
app.use('/api/questions', questionsRouter);
app.use('/api/amc',       amcRouter);
app.use('/api/scans',     scansRouter);
app.use('/api/results',   resultsRouter);
app.use('/api/exams',     aiQuestionsRouter);
app.use('/api/scanner',   scannerRouter);

app.get('/api/health', async (_req, res) => {
  const client = await pool.connect();
  try {
    await client.query('SELECT 1');
    res.json({ status: 'ok', db: 'connected' });
  } finally {
    client.release();
  }
});

// ─── Global error handler ─────────────────────────────────────────────────────
// eslint-disable-next-line no-unused-vars
app.use((err, _req, res, _next) => {
  console.error(err);
  res.status(err.status || 500).json({
    error: err.message || 'Internal Server Error',
  });
});

app.listen(PORT, () => {
  console.log(`🚀  AMC Backend listening on http://0.0.0.0:${PORT}`);
});
