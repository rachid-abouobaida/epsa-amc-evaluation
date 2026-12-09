/* eslint-disable no-console */
/**
 * Construit un concours de démonstration « grandeur nature » de bout en bout :
 *
 *   init → préparation LaTeX → impression des copies → scans simulés
 *        → analyse OMR → notation → association → copies annotées → exports
 *
 * Le script s'appuie sur le service AMC réel (`auto-multiple-choice`) embarqué
 * dans l'image backend. Il est prévu pour l'examen :
 *
 *   « Concours d’entrée EPSA 2026 — Épreuve de Mathématiques »
 *
 * Usage (dans le conteneur backend ou amc-worker) :
 *   node scripts/build-demo-concours.js
 *
 * Variables utiles :
 *   DEMO_CONCOURS_TITLE   titre exact de l'examen (défaut ci-dessous)
 *   DEMO_CONCOURS_DPI     résolution des scans simulés (défaut 300)
 *   DEMO_CONCOURS_KEEP    conserver les scans existants (défaut false)
 */
const path = require('path');
const fs = require('fs');
const { execFile } = require('child_process');
const amcSvc = require('../src/services/amcService');
const { pool } = require('../src/db');

const TITLE =
  process.env.DEMO_CONCOURS_TITLE ||
  'Concours d’entrée EPSA 2026 — Épreuve de Mathématiques';
const DPI = Number(process.env.DEMO_CONCOURS_DPI || 300);
const SKIP_BUILD = /^(1|true|yes|on)$/i.test(String(process.env.DEMO_CONCOURS_SKIP_BUILD || ''));

function run(cmd, args, cwd) {
  return new Promise((resolve, reject) => {
    console.log(`[concours] ${cmd} ${args.join(' ')}`);
    execFile(cmd, args, { cwd, maxBuffer: 32 * 1024 * 1024 }, (err, stdout, stderr) => {
      if (err) {
        err.stdout = stdout;
        err.stderr = stderr;
        return reject(err);
      }
      resolve({ stdout, stderr });
    });
  });
}

function rmrf(target) {
  fs.rmSync(target, { recursive: true, force: true });
}

async function findExam() {
  const r = await pool.query('SELECT id, status FROM exams WHERE title=$1 ORDER BY id DESC LIMIT 1', [
    TITLE,
  ]);
  if (!r.rows.length) {
    throw new Error(
      `Examen introuvable : « ${TITLE} ». Lancez d'abord : npm run seed:demo`,
    );
  }
  return r.rows[0];
}

async function renderAndFillScans(examId) {
  const dir = amcSvc.projectDir(examId);
  const dataDir = path.join(dir, 'data');
  const mergedPdf = path.join(dir, 'copies_merged.pdf');
  const layoutDb = path.join(dataDir, 'layout.sqlite');
  const scoringDb = path.join(dataDir, 'scoring.sqlite');
  const scansDir = path.join(dir, 'scans');
  const tmpDir = path.join(dir, 'scans_tmp');

  for (const file of [mergedPdf, layoutDb, scoringDb]) {
    if (!fs.existsSync(file)) throw new Error(`Fichier manquant : ${file}`);
  }

  rmrf(tmpDir);
  fs.mkdirSync(tmpDir, { recursive: true });
  if (!process.env.DEMO_CONCOURS_KEEP) rmrf(scansDir);
  fs.mkdirSync(scansDir, { recursive: true });

  // Combien de pages par copie ? On le lit dans layout_page : chaque copie
  // peut avoir un nombre de pages légèrement différent selon les retours à la ligne.
  const mapping = await new Promise((resolve, reject) => {
    const py = `
import json, sqlite3, sys
c = sqlite3.connect(sys.argv[1])
rows = list(c.execute("SELECT student, page FROM layout_page ORDER BY student, page"))
print(json.dumps([[int(s), int(p)] for s, p in rows]))
`;
    execFile('python3', ['-c', py, layoutDb], (err, stdout, stderr) => {
      if (err) {
        err.stderr = stderr;
        return reject(err);
      }
      resolve(JSON.parse(stdout));
    });
  });

  if (!mapping.length) throw new Error('layout_page est vide — préparation AMC incomplète');

  const { stdout: pageCountOut } = await run('qpdf', ['--show-npages', mergedPdf]);
  const pageCount = Number.parseInt(String(pageCountOut).trim(), 10);
  if (mapping.length !== pageCount) {
    throw new Error(
      `Incohérence : layout_page=${mapping.length} pages, copies_merged=${pageCount} pages`,
    );
  }

  console.log(`[concours] rendu de ${pageCount} pages à ${DPI} dpi…`);
  await run(
    'pdftoppm',
    ['-r', String(DPI), '-jpeg', '-jpegopt', 'quality=88', mergedPdf, path.join(tmpDir, 'page')],
    dir,
  );

  const rendered = fs
    .readdirSync(tmpDir)
    .filter((f) => /\.jpe?g$/i.test(f))
    .sort();
  if (rendered.length !== pageCount) {
    throw new Error(`pdftoppm a produit ${rendered.length} pages au lieu de ${pageCount}`);
  }

  const planPath = path.join(tmpDir, 'plan.json');
  fs.writeFileSync(
    planPath,
    JSON.stringify({ mapping, files: rendered, scansDir, dpi: DPI }),
    'utf-8',
  );

  const py = String.raw`
import json, os, random, sqlite3, sys
import cv2

plan = json.load(open(sys.argv[1]))
layout_db = sys.argv[2]
scoring_db = sys.argv[3]
tmp_dir = sys.argv[4]

mapping = plan["mapping"]
files = plan["files"]
scans_dir = plan["scansDir"]

layout = sqlite3.connect(layout_db)
scoring = sqlite3.connect(scoring_db)

boxes_by_page = {}
for student, page in mapping:
    if (student, page) in boxes_by_page:
        continue
    rows = layout.execute(
        "SELECT question, answer, xmin, xmax, ymin, ymax "
        "FROM layout_box WHERE student=? AND page=? AND role=1",
        (student, page),
    ).fetchall()
    boxes_by_page[(student, page)] = rows

correct_by_student = {}
for (student,) in scoring.execute("SELECT DISTINCT student FROM scoring_answer"):
    rows = scoring.execute(
        "SELECT question, answer FROM scoring_answer "
        "WHERE student=? AND correct=1",
        (student,),
    ).fetchall()
    correct_by_student[int(student)] = {int(q): int(a) for q, a in rows}

questions_by_student = {}
for (student,) in scoring.execute("SELECT DISTINCT student FROM scoring_question"):
    rows = scoring.execute(
        "SELECT DISTINCT question FROM scoring_question WHERE student=?",
        (student,),
    ).fetchall()
    questions_by_student[int(student)] = sorted(int(q) for (q,) in rows)

plans = {}

def get_plan(student):
    if student in plans:
        return plans[student]
    rng = random.Random(1000 + student * 7919)
    corrects = correct_by_student.get(student, {})
    questions = questions_by_student.get(student, [])

    # Niveau simulé : de ~0.18 à ~0.93, distribution réaliste.
    level = 0.18 + ((student * 47) % 76) / 100.0
    blank_prob = 0.025 if level >= 0.5 else 0.06

    answers = {}
    for q in questions:
        if rng.random() < blank_prob:
            continue
        good = corrects.get(q)
        if good is None:
            continue
        if rng.random() < level:
            answers[q] = good
        else:
            wrong = [a for a in range(1, 5) if a != good]
            answers[q] = rng.choice(wrong)

    correct = sum(1 for q, a in answers.items() if corrects.get(q) == a)
    student_plan = {
        "answers": answers,
        "level": level,
        "correct": correct,
        "total": len(questions),
        "rng": rng,
    }
    plans[student] = student_plan
    return student_plan

written = 0
for idx, fname in enumerate(files):
    student, page = mapping[idx]
    img = cv2.imread(os.path.join(tmp_dir, fname))
    if img is None:
        raise SystemExit(f"Image illisible: {fname}")

    student_plan = get_plan(student)
    rng = student_plan["rng"]
    boxes = boxes_by_page.get((student, page), [])
    answers = student_plan["answers"]

    # Ne remplir que les cases de la page courante.
    for (question, answer, xmin, xmax, ymin, ymax) in boxes:
        if answers.get(int(question)) != int(answer):
            continue
        cx = int((xmin + xmax) / 2)
        cy = int((ymin + ymax) / 2)
        rx = max(6, int((xmax - xmin) * 0.33))
        ry = max(6, int((ymax - ymin) * 0.33))
        jitter_x = rng.randint(-3, 3)
        jitter_y = rng.randint(-3, 3)
        ink = rng.randint(0, 25)
        cv2.ellipse(
            img,
            (cx + jitter_x, cy + jitter_y),
            (rx, ry),
            0,
            0,
            360,
            (ink, ink, ink),
            -1,
            lineType=cv2.LINE_AA,
        )

    # Légère variation de luminosité pour imiter un scan réel.
    if rng.random() < 0.5:
        img = cv2.convertScaleAbs(img, alpha=1.0, beta=rng.randint(-4, 4))

    out_name = f"copie-{student:03d}-page-{page}.jpg"
    cv2.imwrite(os.path.join(scans_dir, out_name), img, [cv2.IMWRITE_JPEG_QUALITY, 88])
    written += 1

print(json.dumps({
    "written": written,
    "scores": {
        str(student): {
            "level": p["level"],
            "correct": p["correct"],
            "total": p["total"],
        }
        for student, p in plans.items()
    },
}))
`;

  const pyPath = path.join(tmpDir, 'fill.py');
  fs.writeFileSync(pyPath, py, 'utf-8');

  // Le plan de réponses doit être partagé entre les pages d'un même étudiant :
  // le script Python ci-dessus garde un plan par page, on le corrige en
  // regroupant les pages d'un étudiant dans un seul appel.
  const { stdout } = await run('python3', [pyPath, planPath, layoutDb, scoringDb, tmpDir], dir);
  const summary = JSON.parse(stdout);

  rmrf(tmpDir);
  return { pageCount, written: summary.written, scores: summary.scores };
}

async function registerScans(examId) {
  const dir = amcSvc.projectDir(examId);
  const scansDir = path.join(dir, 'scans');
  const files = fs
    .readdirSync(scansDir)
    .filter((f) => /\.(jpe?g|png|pdf|tiff?)$/i.test(f))
    .sort();

  await pool.query('DELETE FROM scans WHERE exam_id=$1', [examId]);
  for (const filename of files) {
    await pool.query(
      `INSERT INTO scans
        (exam_id, filename, upload_path, processed, validation_status, validation_score, validation_details)
       VALUES($1,$2,$3,false,'valid',100,'{"source":"demo-concours"}')`,
      [examId, filename, path.join(scansDir, filename)],
    );
  }
  return files.length;
}

async function markScansProcessed(examId) {
  await pool.query('UPDATE scans SET processed=true WHERE exam_id=$1', [examId]);
}

async function main() {
  const exam = await findExam();
  const examId = exam.id;
  console.log(`[concours] examen #${examId} — ${TITLE}`);

  const students = await pool.query('SELECT count(*)::int AS n FROM students WHERE exam_id=$1', [
    examId,
  ]);
  const questions = await pool.query(
    'SELECT count(*)::int AS n FROM questions WHERE exam_id=$1',
    [examId],
  );
  console.log(
    `[concours] ${students.rows[0].n} candidats, ${questions.rows[0].n} questions`,
  );

  if (SKIP_BUILD) {
    console.log('[concours] 1-3/7 compilation et impression ignorées (DEMO_CONCOURS_SKIP_BUILD)');
    const merged = path.join(amcSvc.projectDir(examId), 'copies_merged.pdf');
    if (!fs.existsSync(merged)) {
      throw new Error(`copies_merged.pdf introuvable : ${merged}`);
    }
  } else {
    console.log('[concours] 1/7 initialisation du projet AMC');
    await amcSvc.initProject(examId);

    console.log('[concours] 2/7 compilation LaTeX (sujet + corrigé + calage)');
    await amcSvc.prepareProject(examId);

    console.log('[concours] 3/7 impression des copies nominatives');
    const copies = await amcSvc.generateCopies(examId, { copy_mode: 'named' });
    console.log(`[concours] copies générées : ${copies.count ?? '—'}`);
  }

  console.log('[concours] 4/7 génération de scans simulés');
  const scanSummary = await renderAndFillScans(examId);
  const registered = await registerScans(examId);
  console.log(`[concours] ${registered} pages scannées enregistrées`);

  console.log('[concours] 5/7 analyse OMR');
  const analyse = await amcSvc.analyseScan(examId);
  console.log(`[concours] analyse : ${analyse.scans_analysed} fichiers`);

  console.log('[concours] 6/7 notation et association');
  await amcSvc.noteExam(examId);
  await amcSvc.associateStudents(examId);
  await markScansProcessed(examId);

  console.log('[concours] 7/7 copies annotées + exports');
  rmrf(path.join(amcSvc.projectDir(examId), 'annotated'));
  const annotated = await amcSvc.annotate(examId);
  await amcSvc.exportResults(examId, 'ods');
  await amcSvc.exportResults(examId, 'csv');

  const stats = await pool.query(
    `SELECT count(*)::int AS n FROM students WHERE exam_id=$1`,
    [examId],
  );

  const simulated = Object.values(scanSummary.scores || {});
  const notes = simulated.map((s) => (s.total ? (s.correct / s.total) * 20 : 0));
  const average = notes.length
    ? notes.reduce((a, b) => a + b, 0) / notes.length
    : null;

  console.log('\n[concours] terminé');
  console.log(`  pages scannées : ${scanSummary.pageCount}`);
  console.log(`  copies annotées : ${annotated.annotated_dir}`);
  console.log(`  candidats : ${stats.rows[0].n}`);
  if (average !== null) {
    console.log(
      `  moyenne simulée : ${average.toFixed(2)}/20 (min ${Math.min(...notes).toFixed(2)}, max ${Math.max(...notes).toFixed(2)})`,
    );
  }
}

main()
  .catch((error) => {
    console.error('\n[concours] ÉCHEC :', error.message);
    if (error.stderr) console.error(String(error.stderr).slice(-4000));
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end().catch(() => {});
  });
