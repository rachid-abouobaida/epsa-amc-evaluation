/**
 * POST   /api/questions/:examId        – Ajouter une question
 * POST   /api/questions/import/:examId – Importer des questions depuis JSON
 * GET    /api/questions/:examId        – Lister les questions d'un examen
 * PUT    /api/questions/:questionId    – Modifier une question
 * DELETE /api/questions/:questionId   – Supprimer une question
 *
 * Body for POST/PUT:
 * {
 *   question_number: 1,
 *   wording: "Quelle est la capital du Maroc ?",
 *   question_type: "single",     // single | multiple
 *   answers_layout: "vertical",  // vertical | horizontal
 *   score_correct: 2,
 *   score_wrong: -0.5,
 *   score_empty: 0,
 *   answers: [
 *     { answer_letter: "A", wording: "Rabat", is_correct: true },
 *     { answer_letter: "B", wording: "Casablanca", is_correct: false },
 *     ...
 *   ]
 * }
 */
const router = require('express').Router();
const Joi    = require('joi');
const { pool } = require('../db');

const answerSchema = Joi.object({
  answer_letter: Joi.string().length(1).uppercase().required(),
  wording:       Joi.string().required(),
  is_correct:    Joi.boolean().default(false),
});

const questionSchema = Joi.object({
  question_number: Joi.number().integer().min(1).required(),
  wording:         Joi.string().required(),
  question_type:   Joi.string().valid('single', 'multiple').default('single'),
  answers_layout:  Joi.string().valid('vertical', 'horizontal').default('vertical'),
  score_correct:   Joi.number().default(1),
  score_wrong:     Joi.number().default(0),
  score_empty:     Joi.number().default(0),
  answers:         Joi.array().items(answerSchema).min(2).required(),
}).custom((question, helpers) => {
  const correctCount = question.answers.filter((answer) => answer.is_correct).length;

  if (question.question_type === 'multiple' && correctCount < 2) {
    return helpers.message('Choix multiple : cochez au moins deux réponses correctes.');
  }

  if (correctCount < 1) {
    return helpers.message('Cochez au moins une réponse correcte.');
  }

  return question;
});

function validateQuestionPayload(payload) {
  return questionSchema.validate(payload, {
    abortEarly: false,
    stripUnknown: { objects: true },
  });
}

function isDuplicateQuestionNumberError(error) {
  return error?.code === '23505'
    && String(error.constraint || '').includes('questions_exam_id_question_number');
}

const importSchema = Joi.object({
  questions:        Joi.array().items(questionSchema).min(1).required(),
  replace_existing: Joi.boolean().default(false),
});

async function insertQuestionWithAnswers(client, examId, question) {
  const qr = await client.query(
    `INSERT INTO questions(exam_id, question_number, wording, question_type,
                           answers_layout, score_correct, score_wrong, score_empty)
     VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`,
    [examId, question.question_number, question.wording, question.question_type,
      question.answers_layout, question.score_correct, question.score_wrong, question.score_empty]
  );
  const inserted = qr.rows[0];

  for (const a of question.answers) {
    await client.query(
      `INSERT INTO answers(question_id, answer_letter, wording, is_correct)
       VALUES($1,$2,$3,$4)`,
      [inserted.id, a.answer_letter, a.wording, a.is_correct]
    );
  }

  const ar = await client.query(
    'SELECT * FROM answers WHERE question_id=$1 ORDER BY answer_letter',
    [inserted.id]
  );
  return { ...inserted, answers: ar.rows };
}

// ── POST /api/questions/:examId ───────────────────────────────────────────────
router.post('/:examId', async (req, res) => {
  const { error, value } = validateQuestionPayload(req.body);
  if (error) return res.status(400).json({ error: error.message });

  const { examId } = req.params;
  const client = await pool.connect();

  try {
    await client.query('BEGIN');
    const insertedQuestion = await insertQuestionWithAnswers(client, examId, value);

    await client.query('COMMIT');
    res.status(201).json(insertedQuestion);
  } catch (e) {
    await client.query('ROLLBACK');
    if (isDuplicateQuestionNumberError(e)) {
      return res.status(409).json({
        error: `Une question avec le numéro ${value.question_number} existe déjà pour cet examen.`,
      });
    }
    throw e;
  } finally {
    client.release();
  }
});

// ── POST /api/questions/import/:examId ────────────────────────────────────────
router.post('/import/:examId', async (req, res) => {
  const payload = Array.isArray(req.body) ? { questions: req.body } : req.body;
  const { error, value } = importSchema.validate(payload, { abortEarly: false });
  if (error) {
    return res.status(400).json({
      error: 'Payload JSON invalide',
      details: error.details.map((d) => d.message),
    });
  }

  const examId = parseInt(req.params.examId, 10);
  if (!Number.isInteger(examId) || examId <= 0) {
    return res.status(400).json({ error: 'examId invalide' });
  }

  const exam = await pool.query('SELECT id FROM exams WHERE id=$1', [examId]);
  if (!exam.rows.length) {
    return res.status(404).json({ error: `Examen #${examId} introuvable` });
  }

  const questionNumbers = value.questions.map((q) => q.question_number);
  const duplicateNumbers = questionNumbers.filter((n, i, arr) => arr.indexOf(n) !== i);
  if (duplicateNumbers.length) {
    return res.status(400).json({
      error: `Le JSON contient des question_number dupliqués: ${[...new Set(duplicateNumbers)].join(', ')}`,
    });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    if (value.replace_existing) {
      await client.query('DELETE FROM questions WHERE exam_id=$1', [examId]);
    } else {
      const existing = await client.query(
        `SELECT question_number
         FROM questions
         WHERE exam_id=$1
           AND question_number = ANY($2::int[])`,
        [examId, questionNumbers]
      );

      if (existing.rows.length) {
        await client.query('ROLLBACK');
        return res.status(409).json({
          error: `Des questions existent déjà pour les numéros: ${existing.rows.map((r) => r.question_number).join(', ')}`,
          hint: 'Utilisez replace_existing=true pour remplacer les questions existantes.',
        });
      }
    }

    const inserted = [];
    for (const question of value.questions) {
      const row = await insertQuestionWithAnswers(client, examId, question);
      inserted.push(row);
    }

    await client.query('COMMIT');
    res.status(201).json({
      success: true,
      exam_id: examId,
      inserted_count: inserted.length,
      questions: inserted,
    });
  } catch (e) {
    await client.query('ROLLBACK');
    throw e;
  } finally {
    client.release();
  }
});

// ── GET /api/questions/:examId ────────────────────────────────────────────────
router.get('/:examId', async (req, res) => {
  const questions = await pool.query(
    'SELECT * FROM questions WHERE exam_id=$1 ORDER BY question_number',
    [req.params.examId]
  );
  // Attach answers for each question
  const result = await Promise.all(
    questions.rows.map(async (q) => {
      const ans = await pool.query(
        'SELECT * FROM answers WHERE question_id=$1 ORDER BY answer_letter',
        [q.id]
      );
      return { ...q, answers: ans.rows };
    })
  );
  res.json(result);
});

// ── PUT /api/questions/:questionId ────────────────────────────────────────────
router.put('/:questionId', async (req, res) => {
  const { error, value } = validateQuestionPayload(req.body);
  if (error) return res.status(400).json({ error: error.message });

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const qr = await client.query(
      `UPDATE questions SET question_number=$1, wording=$2, question_type=$3,
              answers_layout=$4, score_correct=$5, score_wrong=$6, score_empty=$7
       WHERE id=$8 RETURNING *`,
      [value.question_number, value.wording, value.question_type, value.answers_layout,
       value.score_correct, value.score_wrong, value.score_empty,
       req.params.questionId]
    );
    if (!qr.rows.length) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Question not found' });
    }

    const qid = qr.rows[0].id;
    await client.query('DELETE FROM answers WHERE question_id=$1', [qid]);
    for (const a of value.answers) {
      await client.query(
        `INSERT INTO answers(question_id, answer_letter, wording, is_correct)
         VALUES($1,$2,$3,$4)`,
        [qid, a.answer_letter, a.wording, a.is_correct]
      );
    }

    await client.query('COMMIT');
    const ar = await pool.query('SELECT * FROM answers WHERE question_id=$1 ORDER BY answer_letter', [qid]);
    res.json({ ...qr.rows[0], answers: ar.rows });
  } catch (e) {
    await client.query('ROLLBACK');
    if (isDuplicateQuestionNumberError(e)) {
      return res.status(409).json({
        error: `Une question avec le numéro ${value.question_number} existe déjà pour cet examen.`,
      });
    }
    throw e;
  } finally {
    client.release();
  }
});

// ── DELETE /api/questions/:questionId ─────────────────────────────────────────
router.delete('/:questionId', async (req, res) => {
  const r = await pool.query('DELETE FROM questions WHERE id=$1 RETURNING id', [req.params.questionId]);
  if (!r.rows.length) return res.status(404).json({ error: 'Question not found' });
  res.json({ deleted: r.rows[0].id });
});

module.exports = router;
