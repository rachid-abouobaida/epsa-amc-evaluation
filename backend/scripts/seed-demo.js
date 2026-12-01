/* eslint-disable no-console */
/**
 * Jeu de données de démonstration EVALIA / AMC.
 * Usage : node scripts/seed-demo.js (dans le conteneur backend)
 */
const { Client } = require('pg');

const DEMO_TITLES = [
  'Concours blanc – Mathématiques',
  'Évaluation – Biologie cellulaire',
  'Test de positionnement – Français',
  'Examen AMC – Informatique',
];

const STUDENTS = [
  ['El Amrani', 'Yassine', 'EPSA-2026-001'],
  ['Bennani', 'Salma', 'EPSA-2026-002'],
  ['Mansouri', 'Omar', 'EPSA-2026-003'],
  ['Alami', 'Noura', 'EPSA-2026-004'],
  ['Zahraoui', 'Mehdi', 'EPSA-2026-005'],
  ['Idrissi', 'Khadija', 'EPSA-2026-006'],
  ['Tazi', 'Youssef', 'EPSA-2026-007'],
  ['Berrada', 'Amina', 'EPSA-2026-008'],
];

const QUESTIONS = {
  'Concours blanc – Mathématiques': [
    {
      wording: 'Quelle est la dérivée de f(x) = x² ?',
      answers: [
        ['A', '2x', true],
        ['B', 'x', false],
        ['C', 'x³', false],
        ['D', '2', false],
      ],
    },
    {
      wording: 'La limite de (sin x)/x en 0 vaut :',
      answers: [
        ['A', '0', false],
        ['B', '1', true],
        ['C', '∞', false],
        ['D', 'Non définie', false],
      ],
    },
    {
      wording: 'Une primitive de cos x est :',
      answers: [
        ['A', '-sin x', false],
        ['B', 'sin x', true],
        ['C', 'cos x', false],
        ['D', 'tan x', false],
      ],
    },
    {
      wording: 'La somme des angles d’un triangle vaut :',
      answers: [
        ['A', '90°', false],
        ['B', '180°', true],
        ['C', '270°', false],
        ['D', '360°', false],
      ],
    },
  ],
  'Évaluation – Biologie cellulaire': [
    {
      wording: 'Quel organite produit l’ATP ?',
      answers: [
        ['A', 'Le noyau', false],
        ['B', 'La mitochondrie', true],
        ['C', 'Le ribosome', false],
        ['D', 'L’appareil de Golgi', false],
      ],
    },
    {
      wording: 'La membrane plasmique est principalement composée de :',
      answers: [
        ['A', 'Protéines et lipides', true],
        ['B', 'ADN et ARN', false],
        ['C', 'Cellulose uniquement', false],
        ['D', 'Amidon', false],
      ],
    },
    {
      wording: 'La photosynthèse a lieu dans :',
      answers: [
        ['A', 'Les chloroplastes', true],
        ['B', 'Les vacuoles', false],
        ['C', 'Le noyau', false],
        ['D', 'Les lysosomes', false],
      ],
    },
  ],
};

async function main() {
  const client = new Client({
    connectionString: process.env.DATABASE_URL,
  });
  await client.connect();

  await client.query(`
    ALTER TABLE exams ADD COLUMN IF NOT EXISTS exam_date DATE;
    ALTER TABLE exams ADD COLUMN IF NOT EXISTS duration_minutes INTEGER;
    ALTER TABLE exams ADD COLUMN IF NOT EXISTS copy_mode VARCHAR(20) DEFAULT 'named';
  `);

  await client.query('BEGIN');

  await client.query(`DELETE FROM exams WHERE title = ANY($1)`, [DEMO_TITLES]);

  const subjectIds = {};
  for (const [name] of [
    ['Mathématiques'],
    ['Biologie'],
    ['Français'],
    ['Informatique'],
  ]) {
    const res = await client.query(
      `INSERT INTO subjects(name) VALUES($1)
       ON CONFLICT(name) DO UPDATE SET name=EXCLUDED.name
       RETURNING id`,
      [name],
    );
    subjectIds[name] = res.rows[0].id;
  }

  const teacherRes = await client.query(
    `INSERT INTO teachers(full_name, email) VALUES($1,$2)
     ON CONFLICT(email) DO UPDATE SET full_name=EXCLUDED.full_name
     RETURNING id`,
    ['Pr. Fatima Zahra Alami', 'pedagogie@epsa.ac.ma'],
  );
  const teacherId = teacherRes.rows[0].id;

  const exams = [
    {
      title: 'Concours blanc – Mathématiques',
      subject: 'Mathématiques',
      status: 'corrected',
      date: '2026-11-15',
      duration: 60,
      created: '2026-11-01T09:00:00Z',
    },
    {
      title: 'Évaluation – Biologie cellulaire',
      subject: 'Biologie',
      status: 'exported',
      date: '2026-10-05',
      duration: 90,
      created: '2026-09-20T09:00:00Z',
    },
    {
      title: 'Test de positionnement – Français',
      subject: 'Français',
      status: 'printed',
      date: '2026-12-10',
      duration: 45,
      created: '2026-11-25T09:00:00Z',
    },
    {
      title: 'Examen AMC – Informatique',
      subject: 'Informatique',
      status: 'draft',
      date: '2026-12-20',
      duration: 60,
      created: '2026-12-01T09:00:00Z',
    },
  ];

  for (const exam of exams) {
    const examRes = await client.query(
      `INSERT INTO exams
        (title, subject_id, teacher_id, status, language, exam_date,
         duration_minutes, created_at, copy_mode)
       VALUES($1,$2,$3,$4,'fr',$5,$6,$7,'named')
       RETURNING id`,
      [
        exam.title,
        subjectIds[exam.subject],
        teacherId,
        exam.status,
        exam.date,
        exam.duration,
        exam.created,
      ],
    );
    const examId = examRes.rows[0].id;

    for (const [lastName, firstName, matricule] of STUDENTS) {
      await client.query(
        `INSERT INTO students(exam_id, last_name, first_name, matricule)
         VALUES($1,$2,$3,$4)`,
        [examId, lastName, firstName, matricule],
      );
    }

    const questionSet = QUESTIONS[exam.title] ?? [];
    for (const [index, question] of questionSet.entries()) {
      const qRes = await client.query(
        `INSERT INTO questions
          (exam_id, question_number, wording, question_type, answers_layout,
           score_correct, score_wrong, score_empty)
         VALUES($1,$2,$3,'single','vertical',1,0,0)
         RETURNING id`,
        [examId, index + 1, question.wording],
      );
      for (const [letter, wording, correct] of question.answers) {
        await client.query(
          `INSERT INTO answers(question_id, answer_letter, wording, is_correct)
           VALUES($1,$2,$3,$4)`,
          [qRes.rows[0].id, letter, wording, correct],
        );
      }
    }

    if (['corrected', 'exported'].includes(exam.status)) {
      const studentsRes = await client.query(
        `SELECT id, matricule FROM students WHERE exam_id=$1 ORDER BY matricule`,
        [examId],
      );
      let copy = 1;
      for (const student of studentsRes.rows) {
        const score = 12 + ((copy * 7) % 8);
        await client.query(
          `INSERT INTO results
            (exam_id, student_id, matricule, copy_number, total_score, max_score, corrected_at)
           VALUES($1,$2,$3,$4,$5,20,$6)`,
          [
            examId,
            student.id,
            student.matricule,
            copy,
            score,
            '2026-11-16T10:00:00Z',
          ],
        );
        copy += 1;
      }
    }
  }

  await client.query('COMMIT');
  await client.end();
  console.log('Demo data ready:', exams.length, 'exams');
}

main().catch(async (error) => {
  console.error(error);
  process.exitCode = 1;
});
