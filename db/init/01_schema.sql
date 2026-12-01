-- ============================================================
-- AMC Database Schema
-- ============================================================

-- Activer l'extension pgvector
CREATE EXTENSION IF NOT EXISTS vector;

-- Subjects / Matières
CREATE TABLE IF NOT EXISTS subjects (
    id          SERIAL PRIMARY KEY,
    name        VARCHAR(120) NOT NULL UNIQUE,
    created_at  TIMESTAMPTZ DEFAULT NOW()
);

-- Teachers / Professeurs
CREATE TABLE IF NOT EXISTS teachers (
    id          SERIAL PRIMARY KEY,
    full_name   VARCHAR(120) NOT NULL,
    email       VARCHAR(120) UNIQUE,
    created_at  TIMESTAMPTZ DEFAULT NOW()
);

-- Exams
CREATE TABLE IF NOT EXISTS exams (
    id              SERIAL PRIMARY KEY,
    title           VARCHAR(255) NOT NULL,
    subject_id      INTEGER REFERENCES subjects(id) ON DELETE SET NULL,
    teacher_id      INTEGER REFERENCES teachers(id) ON DELETE SET NULL,
    status          VARCHAR(40) NOT NULL DEFAULT 'draft',
    -- draft | compiled | printed | scanned | corrected | exported
    amc_project_dir VARCHAR(512),
    assoc_key       VARCHAR(80)  DEFAULT 'matricule',
    language        VARCHAR(10)  NOT NULL DEFAULT 'fr',   -- 'fr' | 'ar'
    created_at      TIMESTAMPTZ DEFAULT NOW(),
    updated_at      TIMESTAMPTZ DEFAULT NOW()
);

-- Students
CREATE TABLE IF NOT EXISTS students (
    id          SERIAL PRIMARY KEY,
    exam_id     INTEGER NOT NULL REFERENCES exams(id) ON DELETE CASCADE,
    last_name   VARCHAR(120) NOT NULL,
    first_name  VARCHAR(120) NOT NULL,
    matricule   VARCHAR(40)  NOT NULL,
    UNIQUE(exam_id, matricule)
);

-- Questions
CREATE TABLE IF NOT EXISTS questions (
    id              SERIAL PRIMARY KEY,
    exam_id         INTEGER NOT NULL REFERENCES exams(id) ON DELETE CASCADE,
    question_number INTEGER NOT NULL,
    wording         TEXT    NOT NULL,
    question_type   VARCHAR(20) NOT NULL DEFAULT 'single',  -- single | multiple | open
    answers_layout  VARCHAR(20) NOT NULL DEFAULT 'vertical', -- vertical | horizontal
    score_correct   NUMERIC(5,2) DEFAULT 1,
    score_wrong     NUMERIC(5,2) DEFAULT 0,
    score_empty     NUMERIC(5,2) DEFAULT 0,
    created_at      TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE(exam_id, question_number)
);

-- Answers / Choices
CREATE TABLE IF NOT EXISTS answers (
    id              SERIAL PRIMARY KEY,
    question_id     INTEGER NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
    answer_letter   CHAR(1)  NOT NULL,  -- A, B, C, D …
    wording         TEXT     NOT NULL,
    is_correct      BOOLEAN  NOT NULL DEFAULT FALSE
);

-- Uploaded scans metadata
CREATE TABLE IF NOT EXISTS scans (
    id              SERIAL PRIMARY KEY,
    exam_id         INTEGER NOT NULL REFERENCES exams(id) ON DELETE CASCADE,
    filename        VARCHAR(512) NOT NULL,
    upload_path     VARCHAR(512) NOT NULL,
    processed       BOOLEAN DEFAULT FALSE,
    uploaded_at     TIMESTAMPTZ DEFAULT NOW()
);

-- Correction results per student
CREATE TABLE IF NOT EXISTS results (
    id              SERIAL PRIMARY KEY,
    exam_id         INTEGER NOT NULL REFERENCES exams(id) ON DELETE CASCADE,
    student_id      INTEGER REFERENCES students(id) ON DELETE SET NULL,
    matricule      VARCHAR(40),
    copy_number     INTEGER,
    total_score     NUMERIC(6,2),
    max_score       NUMERIC(6,2),
    corrected_at    TIMESTAMPTZ DEFAULT NOW()
);

-- Trigger: auto-update updated_at on exams
CREATE OR REPLACE FUNCTION update_timestamp()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_exams_updated ON exams;
CREATE TRIGGER trg_exams_updated
    BEFORE UPDATE ON exams
    FOR EACH ROW EXECUTE FUNCTION update_timestamp();

-- ─── RAG : Chunks de cours avec embeddings pgvector ──────────────────────────
CREATE TABLE IF NOT EXISTS course_chunks (
    id          SERIAL PRIMARY KEY,
    exam_id     INTEGER NOT NULL REFERENCES exams(id) ON DELETE CASCADE,
    filename    VARCHAR(512) NOT NULL,
    chunk_index INTEGER NOT NULL,
    content     TEXT NOT NULL,
    -- nomic-embed-text produit des vecteurs de dimension 768
    embedding   vector(768),
    created_at  TIMESTAMPTZ DEFAULT NOW()
);

-- Index HNSW pour recherche sémantique rapide (cosine similarity)
CREATE INDEX IF NOT EXISTS idx_course_chunks_embedding
    ON course_chunks USING hnsw (embedding vector_cosine_ops)
    WITH (m = 16, ef_construction = 64);

CREATE INDEX IF NOT EXISTS idx_course_chunks_exam_id
    ON course_chunks(exam_id);
