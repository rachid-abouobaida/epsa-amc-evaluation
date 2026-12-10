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
  'Examen – Informatique',
  'Contrôle Continu — Productions Végétales & Écologie',
  'Concours d’entrée EPSA 2026 — Épreuve de Mathématiques',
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

const STUDENTS_CONTROLE = [
  ['EL FASSI', 'Ahmed', '10001'],
  ['BENALI', 'Youssef', '10002'],
  ['LAKHDAR', 'Karim', '10003'],
  ['AMRANI', 'Mehdi', '10004'],
  ['EL MANSOURI', 'Omar', '10005'],
  ['BERRADA', 'Hicham', '10006'],
  ['TAHIRI', 'Adil', '10007'],
  ['ZIANI', 'Mustapha', '10008'],
  ['CHERKAOUI', 'Said', '10009'],
  ['EL IDRISSI', 'Imane', '10010'],
  ['BENJELLOUN', 'Salma', '10011'],
  ['KETTANI', 'Hamza', '10012'],
  ['SOUFIANE', 'Anas', '10013'],
  ['NAJMI', 'Yassine', '10014'],
  ['EL ALAOUI', 'Mohamed', '10015'],
  ['HAFIDI', 'Ayoub', '10016'],
  ['DAOUDI', 'Othmane', '10017'],
  ['EL GHAZI', 'Samir', '10018'],
];

const CONCOURS_NOMS = [
  'ALAOUI', 'AMRANI', 'BENANI', 'BENJELLOUN', 'BENNANI',
  'BERRADA', 'BOUAZZA', 'CHERKAOUI', 'DAOUDI', 'EL AMRANI',
  'EL FASSI', 'EL IDRISSI', 'EL MANSOURI', 'EL OUALI', 'HAFIDI',
  'IDRISSI', 'KETTANI', 'LAKHDAR', 'MANSOURI', 'NAJMI',
  'OUAZZANI', 'SAIDI', 'TAHIRI', 'ZAHRAOUI', 'ZIANI',
  'AIT ALI', 'AZIZI', 'BAKKALI', 'BELGHITI', 'BENNIS',
  'BOUHLAL', 'CHAKIR', 'CHRAIBI', 'DRISSI', 'FADILI',
  'GHALI', 'HAMDAOU', 'IRAQI', 'JABRI', 'KADIRI',
  'KABBAJ', 'LAMRANI', 'LAHLOU', 'MERNISSI', 'NACIRI',
  'OUALI', 'RAHMANI', 'SABRI', 'TAZI', 'ZAID',
];

const CONCOURS_PRENOMS = [
  'Yassine', 'Salma', 'Omar', 'Noura', 'Mehdi',
  'Khadija', 'Youssef', 'Amina', 'Adil', 'Imane',
  'Hamza', 'Anas', 'Sara', 'Mohamed', 'Ayoub',
  'Lina', 'Reda', 'Hajar', 'Ilyas', 'Meryem',
  'Othmane', 'Aya', 'Amine', 'Nisrine', 'Bilal',
  'Soukaina', 'Karim', 'Chaimae', 'Hicham', 'Ikram',
  'Abdelilah', 'Rim', 'Aymane', 'Safaa', 'Zakaria',
  'Ahlam', 'Younes', 'Ghita', 'Iliass', 'Kenza',
  'Rachid', 'Asmae', 'Soufiane', 'Hind', 'Nabil',
  'Loubna', 'Tarik', 'Sanae', 'Walid', 'Nada',
];

// 100 combinaisons uniques : chaque prénom et chaque nom n'apparaît que
// deux fois au maximum, avec des associations variées.
const STUDENTS_CONCOURS = Array.from({ length: 100 }, (_, i) => {
  const firstIndex = i % CONCOURS_PRENOMS.length;
  const lastIndex =
    (i + Math.floor(i / CONCOURS_PRENOMS.length) * 17) %
    CONCOURS_NOMS.length;
  return [
    CONCOURS_NOMS[lastIndex],
    CONCOURS_PRENOMS[firstIndex],
    `EPSA-2026-${String(i + 1).padStart(3, '0')}`,
  ];
});

const QUESTIONS_CONCOURS = [
  ['Quelle est la dérivée de f(x) = x³ ?', ['3x²', true], ['x²', false], ['3x', false], ['x⁴/4', false]],
  ['La limite de (sin x)/x lorsque x tend vers 0 vaut :', ['1', true], ['0', false], ['∞', false], ['Non définie', false]],
  ['Une primitive de cos x est :', ['sin x', true], ['-sin x', false], ['cos x', false], ['tan x', false]],
  ['La somme des angles d’un triangle vaut :', ['180°', true], ['90°', false], ['270°', false], ['360°', false]],
  ['Quelle est la dérivée de f(x) = ln x sur ]0, +∞[ ?', ['1/x', true], ['ln x', false], ['x', false], ['-1/x²', false]],
  ['Que vaut e⁰ ?', ['1', true], ['0', false], ['e', false], ['Indéfini', false]],
  ['Les solutions de x² − 5x + 6 = 0 sont :', ['2 et 3', true], ['−2 et −3', false], ['1 et 6', false], ['−1 et −6', false]],
  ['Pour tout réel x, sin²x + cos²x vaut :', ['1', true], ['0', false], ['2', false], ['sin 2x', false]],
  ['Quelle est la dérivée de f(x) = exp(2x) ?', ['2·exp(2x)', true], ['exp(2x)', false], ['2x·exp(2x)', false], ['exp(x)', false]],
  ['L’intégrale de 0 à 1 de x dx vaut :', ['1/2', true], ['1', false], ['0', false], ['2', false]],
  ['Si f(x) = x², alors f′(3) vaut :', ['6', true], ['9', false], ['3', false], ['12', false]],
  ['log₁₀(1000) vaut :', ['3', true], ['2', false], ['10', false], ['100', false]],
  ['La suite uₙ = 2n + 1. Que vaut u₅ ?', ['11', true], ['10', false], ['9', false], ['13', false]],
  ['La probabilité d’obtenir un 6 avec un dé équilibré est :', ['1/6', true], ['1/2', false], ['1/3', false], ['6', false]],
  ['Combien de façons de choisir 2 éléments parmi 5 ?', ['10', true], ['20', false], ['5', false], ['25', false]],
  ['L’équation 2ˣ = 8 admet pour solution :', ['x = 3', true], ['x = 2', false], ['x = 4', false], ['x = 8', false]],
  ['L’aire d’un cercle de rayon 2 vaut :', ['4π', true], ['2π', false], ['π', false], ['8π', false]],
  ['Que vaut cos(0) ?', ['1', true], ['0', false], ['−1', false], ['π', false]],
  ['Quelle est la dérivée de f(x) = 1/x ?', ['−1/x²', true], ['1/x²', false], ['ln x', false], ['−1/x', false]],
  ['La limite de (1 + 1/n)ⁿ quand n tend vers +∞ vaut :', ['e', true], ['1', false], ['0', false], ['+∞', false]],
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
  'Test de positionnement – Français': [
    {
      wording: 'Quel est le synonyme de « rapide » ?',
      answers: [
        ['A', 'Véloce', true],
        ['B', 'Lent', false],
        ['C', 'Lourd', false],
        ['D', 'Fragile', false],
      ],
    },
    {
      wording: 'Quelle phrase est correctement accentuée ?',
      answers: [
        ['A', 'Ça va ?', true],
        ['B', 'Ca va ?', false],
        ['C', 'Cà va ?', false],
        ['D', 'Çà va ?', false],
      ],
    },
    {
      wording: 'Lequel de ces mots est un adverbe ?',
      answers: [
        ['A', 'Rapidement', true],
        ['B', 'Rapide', false],
        ['C', 'Rapidité', false],
        ['D', 'Rapider', false],
      ],
    },
    {
      wording: 'Dans « Les candidats ont été convoqués », quel est le temps verbal ?',
      answers: [
        ['A', 'Passé composé', true],
        ['B', 'Présent', false],
        ['C', 'Futur simple', false],
        ['D', 'Imparfait', false],
      ],
    },
  ],
  'Examen – Informatique': [
    {
      wording: 'Que signifie CPU ?',
      answers: [
        ['A', 'Central Processing Unit', true],
        ['B', 'Computer Personal Unit', false],
        ['C', 'Central Program Utility', false],
        ['D', 'Control Processing User', false],
      ],
    },
    {
      wording: 'Quelle structure de données fonctionne en LIFO ?',
      answers: [
        ['A', 'Pile', true],
        ['B', 'File', false],
        ['C', 'Arbre', false],
        ['D', 'Graphe', false],
      ],
    },
    {
      wording: 'Quel langage est interprété par un navigateur ?',
      answers: [
        ['A', 'JavaScript', true],
        ['B', 'C', false],
        ['C', 'Java', false],
        ['D', 'Python', false],
      ],
    },
    {
      wording: 'Que fait une instruction if ?',
      answers: [
        ['A', 'Exécute un bloc selon une condition', true],
        ['B', 'Répète un bloc à l’infini', false],
        ['C', 'Déclare une constante', false],
        ['D', 'Compile le programme', false],
      ],
    },
  ],
  'Contrôle Continu — Productions Végétales & Écologie': [
    {
      wording: 'Quel est le rôle principal de la matière organique dans un sol agricole ?',
      answers: [
        ['A', 'Améliorer la structure du sol et contribuer à sa fertilité', true],
        ['B', 'Remplacer totalement les besoins en irrigation', false],
        ['C', 'Empêcher toute activité des micro-organismes du sol', false],
        ['D', 'Augmenter uniquement la salinité du sol', false],
      ],
    },
    {
      wording: 'Quel indicateur mesure le mieux l’activité biologique d’un sol ?',
      answers: [
        ['A', 'La respiration du sol', true],
        ['B', 'La couleur des feuilles', false],
        ['C', 'La hauteur des plants', false],
        ['D', 'La densité du sable', false],
      ],
    },
  ],  'Concours d’entrée EPSA 2026 — Épreuve de Mathématiques': QUESTIONS_CONCOURS.map(
    ([wording, ...answers]) => ({
      wording,
      answers: answers.map(([text, correct], index) => [
        String.fromCharCode(65 + index),
        text,
        correct,
      ]),
    }),
  ),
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
    ['Agronomie Appliquée'],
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
      title: 'Examen – Informatique',
      subject: 'Informatique',
      status: 'draft',
      date: '2026-12-20',
      duration: 60,
      created: '2026-12-01T09:00:00Z',
    },
    {
      title: 'Contrôle Continu — Productions Végétales & Écologie',
      subject: 'Agronomie Appliquée',
      status: 'printed',
      date: '2026-12-08',
      duration: 90,
      created: '2026-12-01T09:00:00Z',
      students: STUDENTS_CONTROLE,
    },
    {
      title: 'Concours d’entrée EPSA 2026 — Épreuve de Mathématiques',
      subject: 'Mathématiques',
      status: 'draft',
      date: '2026-12-14',
      duration: 120,
      created: '2026-12-01T09:00:00Z',
      students: STUDENTS_CONCOURS,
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

    for (const [lastName, firstName, matricule] of exam.students ?? STUDENTS) {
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
      // Répartit la bonne réponse sur A/B/C/D selon la position de la question
      // pour éviter qu'elle soit toujours le premier choix.
      const orderedAnswers = question.answers.map(
        (_, answerIndex) =>
          question.answers[(answerIndex + index) % question.answers.length],
      );
      for (const [answerIndex, [, wording, correct]] of orderedAnswers.entries()) {
        await client.query(
          `INSERT INTO answers(question_id, answer_letter, wording, is_correct)
           VALUES($1,$2,$3,$4)`,
          [qRes.rows[0].id, String.fromCharCode(65 + answerIndex), wording, correct],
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
