/**
 * POST   /api/exams          – Créer un examen
 * GET    /api/exams          – Lister les examens
 * GET    /api/exams/:id      – Détail d'un examen
 * PUT    /api/exams/:id      – Modifier un examen
 * DELETE /api/exams/:id      – Supprimer un examen
 */
const router = require('express').Router();
const Joi    = require('joi');
const { pool } = require('../db');

const baseSchema = Joi.object({
  title:       Joi.string().trim().max(255).required(),
  subject_id:  Joi.number().integer().optional().allow(null),
  teacher_id:  Joi.number().integer().optional().allow(null),
  // Convenience: create subject/teacher on the fly
  subject_name:  Joi.string().trim().max(120).optional().allow(''),
  teacher_name:  Joi.string().trim().max(120).optional().allow(''),
  teacher_email: Joi.string().email().optional().allow(null, ''),
  language:      Joi.string().valid('fr', 'ar').default('fr').optional(),
  exam_date:     Joi.date().iso().optional().allow(null).empty(''),
  duration_minutes: Joi.number().integer().min(1).max(600).optional().allow(null).empty(''),
  show_controllers_box: Joi.boolean().optional(),
  page_margin_top_mm: Joi.number().integer().min(25).optional(),
  page_margin_bottom_mm: Joi.number().integer().min(25).optional(),
  page_margin_left_mm: Joi.number().integer().min(15).optional(),
  page_margin_right_mm: Joi.number().integer().min(15).optional(),
  question_columns: Joi.number().integer().min(1).max(3).optional(),
  show_question_column_separator: Joi.boolean().optional(),
  show_question_separator: Joi.boolean().optional(),
  shuffle_questions_and_choices: Joi.boolean().optional(),
});

function todayIsoDate() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function isoDateOnly(value) {
  if (!value) return '';
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return String(value).slice(0, 10);
}

function matchesLanguage(text, language) {
  const value = String(text || '').trim();
  if (!value) return true;
  const hasArabic = /[\u0600-\u06FF]/.test(value);
  const hasLatin = /[A-Za-zÀ-ÖØ-öø-ÿ]/.test(value);
  return language === 'ar'
    ? hasArabic && !hasLatin
    : hasLatin && !hasArabic;
}

function validateCreateExam(value, helpers) {
  const language = value.language || 'fr';
  const subjectName = String(value.subject_name || '').trim();

  if (!subjectName && !value.subject_id) {
    return helpers.message('La matière est obligatoire.');
  }

  if (value.duration_minutes === null || value.duration_minutes === undefined || value.duration_minutes === '') {
    return helpers.message('La durée est obligatoire.');
  }

  if (!value.exam_date) {
    return helpers.message('La date est obligatoire.');
  }

  if (value.exam_date && isoDateOnly(value.exam_date) < todayIsoDate()) {
    return helpers.message('La date ne doit pas être dans le passé.');
  }

  if (!matchesLanguage(value.title, language) || (subjectName && !matchesLanguage(subjectName, language))) {
    return helpers.message(
      language === 'ar'
        ? 'Le titre et la matière doivent être saisis en arabe.'
        : 'Le titre et la matière doivent être saisis en français.'
    );
  }

  return value;
}

const createSchema = baseSchema.custom(validateCreateExam);
const updateSchema = baseSchema;

// ── helpers ──────────────────────────────────────────────────────────────────
async function upsertSubject(client, name) {
  const r = await client.query(
    `INSERT INTO subjects(name) VALUES($1)
     ON CONFLICT(name) DO UPDATE SET name=EXCLUDED.name
     RETURNING id`,
    [name]
  );
  return r.rows[0].id;
}

async function upsertTeacher(client, full_name, email) {
  if (email) {
    const r = await client.query(
      `INSERT INTO teachers(full_name, email) VALUES($1,$2)
       ON CONFLICT(email) DO UPDATE SET full_name=EXCLUDED.full_name
       RETURNING id`,
      [full_name, email]
    );
    return r.rows[0].id;
  }
  const r = await client.query(
    `INSERT INTO teachers(full_name) VALUES($1) RETURNING id`,
    [full_name]
  );
  return r.rows[0].id;
}

// ── POST /api/exams ──────────────────────────────────────────────────────────
router.post('/', async (req, res) => {
  const { error, value } = createSchema.validate(req.body);
  if (error) return res.status(400).json({ error: error.message });

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    let subject_id = value.subject_id;
    if (!subject_id && value.subject_name) {
      subject_id = await upsertSubject(client, value.subject_name);
    }

    let teacher_id = value.teacher_id;
    if (!teacher_id && value.teacher_name) {
      teacher_id = await upsertTeacher(client, value.teacher_name, value.teacher_email);
    }

    const r = await client.query(
      `INSERT INTO exams(
         title, subject_id, teacher_id, language, exam_date, duration_minutes,
         show_controllers_box, page_margin_top_mm, page_margin_bottom_mm,
         page_margin_left_mm, page_margin_right_mm, question_columns,
         show_question_column_separator, show_question_separator, shuffle_questions_and_choices
       )
       VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15) RETURNING *`,
      [
        value.title,
        subject_id || null,
        teacher_id || null,
        value.language || 'fr',
        value.exam_date || null,
        value.duration_minutes ?? null,
        value.show_controllers_box ?? true,
        value.page_margin_top_mm ?? 25,
        value.page_margin_bottom_mm ?? 25,
        value.page_margin_left_mm ?? 15,
        value.page_margin_right_mm ?? 15,
        value.question_columns ?? 1,
        value.show_question_column_separator ?? false,
        value.show_question_separator ?? false,
        value.shuffle_questions_and_choices ?? true,
      ]
    );

    await client.query('COMMIT');
    res.status(201).json(r.rows[0]);
  } catch (e) {
    await client.query('ROLLBACK');
    throw e;
  } finally {
    client.release();
  }
});

// ── GET /api/exams ────────────────────────────────────────────────────────────
router.get('/', async (_req, res) => {
  const r = await pool.query(`
    SELECT e.*, s.name AS subject_name, t.full_name AS teacher_name
    FROM exams e
    LEFT JOIN subjects s ON s.id = e.subject_id
    LEFT JOIN teachers t ON t.id = e.teacher_id
    ORDER BY e.created_at DESC
  `);
  res.json(r.rows);
});

// ── GET /api/exams/:id ────────────────────────────────────────────────────────
router.get('/:id', async (req, res) => {
  const r = await pool.query(`
    SELECT e.*, s.name AS subject_name, t.full_name AS teacher_name
    FROM exams e
    LEFT JOIN subjects s ON s.id = e.subject_id
    LEFT JOIN teachers t ON t.id = e.teacher_id
    WHERE e.id = $1
  `, [req.params.id]);
  if (!r.rows.length) return res.status(404).json({ error: 'Exam not found' });
  res.json(r.rows[0]);
});

// ── PUT /api/exams/:id ────────────────────────────────────────────────────────
router.put('/:id', async (req, res) => {
  const { error, value } = updateSchema.validate(req.body);
  if (error) return res.status(400).json({ error: error.message });

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    let subject_id = value.subject_id;
    if (!subject_id && value.subject_name) subject_id = await upsertSubject(client, value.subject_name);

    let teacher_id = value.teacher_id;
    if (!teacher_id && value.teacher_name) teacher_id = await upsertTeacher(client, value.teacher_name, value.teacher_email);

    const r = await client.query(
      `UPDATE exams
       SET title=$1, subject_id=$2, teacher_id=$3, language=$4, exam_date=$5, duration_minutes=$6,
           show_controllers_box=$7, page_margin_top_mm=$8, page_margin_bottom_mm=$9,
           page_margin_left_mm=$10, page_margin_right_mm=$11, question_columns=$12,
           show_question_column_separator=$13, show_question_separator=$14,
           shuffle_questions_and_choices=$15
       WHERE id=$16 RETURNING *`,
      [
        value.title,
        subject_id || null,
        teacher_id || null,
        value.language || 'fr',
        value.exam_date || null,
        value.duration_minutes ?? null,
        value.show_controllers_box ?? true,
        value.page_margin_top_mm ?? 25,
        value.page_margin_bottom_mm ?? 25,
        value.page_margin_left_mm ?? 15,
        value.page_margin_right_mm ?? 15,
        value.question_columns ?? 1,
        value.show_question_column_separator ?? false,
        value.show_question_separator ?? false,
        value.shuffle_questions_and_choices ?? true,
        req.params.id,
      ]
    );
    if (!r.rows.length) return res.status(404).json({ error: 'Exam not found' });

    await client.query('COMMIT');
    res.json(r.rows[0]);
  } catch (e) {
    await client.query('ROLLBACK');
    throw e;
  } finally {
    client.release();
  }
});

// ── DELETE /api/exams/:id ─────────────────────────────────────────────────────
router.delete('/:id', async (req, res) => {
  const r = await pool.query('DELETE FROM exams WHERE id=$1 RETURNING id', [req.params.id]);
  if (!r.rows.length) return res.status(404).json({ error: 'Exam not found' });
  res.json({ deleted: r.rows[0].id });
});

module.exports = router;
