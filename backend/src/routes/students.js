/**
 * POST /api/students/upload/:examId  – Import CSV (nom,prenom,matricule)
 * GET  /api/students/:examId         – Lister les candidats d'un examen
 * DELETE /api/students/:id           – Supprimer un étudiant
 */
const router  = require('express').Router();
const multer  = require('multer');
const { parse } = require('csv-parse/sync');
const { execFile } = require('child_process');
const os = require('os');
const path = require('path');
const fs = require('fs');
const fsP = fs.promises;
const { pool }  = require('../db');
const amcSvc = require('../services/amcService');

const upload = multer({ storage: multer.memoryStorage() });

function normalizeHeader(value) {
  return String(value || '').toLowerCase().replace(/[\s-]/g, '_').trim();
}

function normalizeSortDirection(value) {
  return String(value || '').trim().toLowerCase() === 'desc' ? 'desc' : 'asc';
}

function resolveStudentsSortColumn(sortColumnNorm, assocKeyNorm) {
  if (['nom', 'last_name', 'lastname'].includes(sortColumnNorm)) return 'last_name';
  if (['prenom', 'first_name', 'firstname'].includes(sortColumnNorm)) return 'first_name';
  if (['matricule', 'massar_code'].includes(sortColumnNorm)) return 'matricule';
  if (sortColumnNorm && sortColumnNorm === assocKeyNorm) return 'assoc_code';
  return 'sort_value';
}

function csvCell(value) {
  const v = String(value ?? '');
  if (/[",\n\r]/.test(v)) return `"${v.replace(/"/g, '""')}"`;
  return v;
}

function escapeTex(value) {
  return String(value ?? '')
    .replace(/\\/g, '\\textbackslash{}')
    .replace(/([&%$#_{}])/g, '\\$1')
    .replace(/~/g, '\\~{}')
    .replace(/\^/g, '\\^{}')
    .replace(/\r?\n/g, ' ');
}

function runCommand(cmd, args, cwd) {
  return new Promise((resolve, reject) => {
    execFile(cmd, args, { cwd, maxBuffer: 20 * 1024 * 1024 }, (err, stdout, stderr) => {
      if (err) {
        const e = new Error(`Command failed: ${cmd} ${args.join(' ')}\n${stderr || err.message}`);
        e.stdout = stdout;
        e.stderr = stderr;
        return reject(e);
      }
      resolve({ stdout, stderr });
    });
  });
}

async function buildPrintableStudentsPdf({ examId, examRow, students, assocKey, now }) {
  const tmpDir = await fsP.mkdtemp(path.join(os.tmpdir(), 'amc-students-export-'));
  const texPath = path.join(tmpDir, 'students_list.tex');
  const pdfPath = path.join(tmpDir, 'students_list.pdf');
  const examTitle = escapeTex(examRow.title || '');
  const subjectName = escapeTex(examRow.subject_name || '-');
  const sortLabel = `${escapeTex(examRow.students_sort_column || 'sort_order_index')} (${escapeTex(examRow.students_sort_direction || 'asc')})`;
  const generatedAt = escapeTex(now.toLocaleString('fr-FR'));

  const rowsTex = students.map((s, i) => {
    const num = i + 1;
    const lastName = escapeTex(s.last_name || '');
    const firstName = escapeTex(s.first_name || '');
    const matricule = escapeTex(s.matricule || '');
    return `${num} & ${lastName} & ${firstName} & ${matricule} & \\\\ \\hline`;
  }).join('\n');

  const latex = `\\documentclass[a4paper,10pt]{article}
\\usepackage[a4paper,left=12mm,right=12mm,top=12mm,bottom=12mm]{geometry}
\\usepackage{longtable}
\\usepackage{array}
\\usepackage{fontspec}
\\usepackage{fancyhdr}
\\usepackage{lastpage}
\\setmainfont{DejaVu Sans}
\\setlength{\\parindent}{0pt}
\\setlength{\\tabcolsep}{4pt}
\\renewcommand{\\arraystretch}{1.25}
\\pagestyle{fancy}
\\fancyhf{}
\\renewcommand{\\headrulewidth}{0pt}
\\renewcommand{\\footrulewidth}{0pt}
\\fancyfoot[C]{\\thepage/\\pageref{LastPage}}
\\begin{document}
\\small
\\noindent\\fbox{\\parbox{\\dimexpr\\linewidth-2\\fboxsep-2\\fboxrule\\relax}{\\centering\\Large\\textbf{Liste des candidats}}}\\\\[2mm]
\\noindent
\\begin{tabular}{@{}p{0.49\\linewidth}@{\\hspace{0.02\\linewidth}}p{0.49\\linewidth}@{}}
\\parbox{\\linewidth}{\\textbf{Examen:} ${examTitle}}
&
\\parbox{\\linewidth}{\\textbf{Matière:} ${subjectName}}
\\\\[1.2mm]
\\parbox{\\linewidth}{\\textbf{Total:} ${students.length}}
&
\\parbox{\\linewidth}{\\textbf{Tri:} ${sortLabel}}
\\\\[1.2mm]
\\multicolumn{2}{@{}p{\\linewidth}@{}}{
\\parbox{\\linewidth}{\\textbf{Généré le:} ${generatedAt}}
}
\\end{tabular}
\\\\[2mm]

\\begin{longtable}{|>{\\centering\\arraybackslash}p{1.0cm}|p{4.3cm}|p{4.3cm}|p{4.1cm}|p{4.2cm}|}
\\hline
\\textbf{N\\textdegree} & \\textbf{Nom} & \\textbf{Prénom} & \\textbf{Num examen} & \\textbf{Signature} \\\\ \\hline
\\endfirsthead
\\hline
\\textbf{N\\textdegree} & \\textbf{Nom} & \\textbf{Prénom} & \\textbf{Num examen} & \\textbf{Signature} \\\\ \\hline
\\endhead
${rowsTex}
\\end{longtable}
\\end{document}
`;

  await fsP.writeFile(texPath, latex, 'utf-8');
  try {
    await runCommand('xelatex', ['-interaction=nonstopmode', '-halt-on-error', '-file-line-error', '-output-directory', tmpDir, texPath], tmpDir);
    await runCommand('xelatex', ['-interaction=nonstopmode', '-halt-on-error', '-file-line-error', '-output-directory', tmpDir, texPath], tmpDir);
    return await fsP.readFile(pdfPath);
  } finally {
    try { await fsP.rm(tmpDir, { recursive: true, force: true }); } catch (_) {}
  }
}

// ── POST /api/students/upload/:examId ─────────────────────────────────────────
router.post('/upload/:examId', upload.single('file'), async (req, res) => {
  const { examId } = req.params;

  // Check exam exists
  const examCheck = await pool.query('SELECT id FROM exams WHERE id=$1', [examId]);
  if (!examCheck.rows.length) return res.status(404).json({ error: 'Exam not found' });

  if (!req.file) return res.status(400).json({ error: 'No CSV file uploaded' });

  // Parse CSV – expected columns: nom, prenom, num_ordre  (case-insensitive)
  const records = parse(req.file.buffer.toString('utf-8'), {
    columns: true,
    skip_empty_lines: true,
    trim: true,
  });

  if (!records.length) return res.status(400).json({ error: 'CSV file is empty' });

  // Determine association key: sent by client or auto-detect from CSV headers
  const rawHeaders = Object.keys(records[0])
  const assocKey = req.body.assocKey ||
    rawHeaders.find(h => /matricule|num_examen|num_ordre|numero_ordre|numéro_ordre|ordre|code_massar|code_id|identifiant/i.test(h) && !/nom|prenom|name/i.test(h)) ||
    rawHeaders[rawHeaders.length - 1];

  const sortColumn = req.body.sortColumn || assocKey;
  const assocKeyNorm = normalizeHeader(assocKey);
  const sortColumnNorm = normalizeHeader(sortColumn);
  const sortDirection = normalizeSortDirection(req.body.sortDirection);
  const studentsSortColumn = resolveStudentsSortColumn(sortColumnNorm, assocKeyNorm);

  // Normalise column names (handle various casings / separators)
  const normalise = (obj) => {
    const norm = {};
    for (const [k, v] of Object.entries(obj)) {
      norm[normalizeHeader(k)] = v;
    }
    return norm;
  };

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    let inserted = 0;
    let skipped  = 0;

    for (let rowIndex = 0; rowIndex < records.length; rowIndex++) {
      const raw = records[rowIndex];
      const row = normalise(raw);
      const last_name   = row.nom   || row.last_name  || row.lastname  || '';
      const first_name  = row.prenom|| row.first_name || row.firstname || '';
      const rawMatricule = row.matricule || row.num_examen || row.num_ordre || row.numero_ordre || row['numéro_ordre'] || row.ordre || row.code_massar || row.code || '';
      // Value of the chosen association key column (may differ from matricule)
      const assoc_code  = row[assocKeyNorm] || rawMatricule || '';
      // Le numéro d'examen devient l'identifiant stocké lorsqu'aucun matricule historique n'existe.
      const matricule   = rawMatricule || assoc_code;
      const sort_value  = row[sortColumnNorm] || '';
      const sort_order_index = rowIndex + 1;

      if (!last_name || !assoc_code) { skipped++; continue; }

      try {
        await client.query(
          `INSERT INTO students(exam_id, last_name, first_name, matricule, assoc_code, sort_value, sort_order_index)
           VALUES($1,$2,$3,$4,$5,$6,$7)
           ON CONFLICT(exam_id, matricule) DO UPDATE SET
             last_name=$2, first_name=$3, assoc_code=$5, sort_value=$6, sort_order_index=$7`,
          [examId, last_name, first_name, matricule, assoc_code, sort_value, sort_order_index]
        );
        inserted++;
      } catch (e) {
        skipped++;
      }
    }

    await client.query('COMMIT');
    // Save the chosen association key on the exam
    await pool.query(
      `UPDATE exams
       SET assoc_key=$1, students_sort_column=$2, students_sort_direction=$3
       WHERE id=$4`,
      [assocKey, studentsSortColumn, sortDirection, examId]
    );
    res.status(201).json({ inserted, skipped, assocKey, sortColumn, sortDirection });
  } catch (e) {
    await client.query('ROLLBACK');
    throw e;
  } finally {
    client.release();
  }
});

// ── GET /api/students/export/:examId ──────────────────────────────────────────
router.get('/export/:examId', async (req, res) => {
  const examId = req.params.examId;
  const format = String(req.query.format || 'pdf').trim().toLowerCase();
  const now = new Date();

  const exam = await pool.query(
    `SELECT e.id, e.title, e.assoc_key, e.students_sort_column, e.students_sort_direction,
            s.name AS subject_name
     FROM exams e
     LEFT JOIN subjects s ON s.id = e.subject_id
     WHERE e.id=$1`,
    [examId]
  );
  if (!exam.rows.length) return res.status(404).json({ error: 'Exam not found' });

  const examRow = exam.rows[0];
  const students = await amcSvc.getOrderedStudents(examId);
  const assocKey = (examRow.assoc_key || 'matricule').trim();
  const exportBaseName = `liste_etudiants_exam_${examId}`;

  if (format === 'csv') {
    const lines = [
      ['numero', 'nom', 'prenom', 'num_ordre', assocKey].join(','),
      ...students.map((s, i) => ([
        csvCell(i + 1),
        csvCell(s.last_name || ''),
        csvCell(s.first_name || ''),
        csvCell(s.matricule || ''),
        csvCell(s.assoc_code || s.matricule || ''),
      ].join(','))),
    ];
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${exportBaseName}.csv"`);
    return res.send(lines.join('\n'));
  }
  const pdfBuffer = await buildPrintableStudentsPdf({ examId, examRow, students, assocKey, now });
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `inline; filename="${exportBaseName}.pdf"`);
  return res.send(pdfBuffer);
});

// ── GET /api/students/:examId ─────────────────────────────────────────────────
router.get('/:examId', async (req, res) => {
  const rows = await amcSvc.getOrderedStudents(req.params.examId);
  res.json(rows.map((s, i) => ({ ...s, order_no: i + 1 })));
});

// ── DELETE /api/students (bulk) ───────────────────────────────────────────────
router.delete('/', async (req, res) => {
  const rawIds = Array.isArray(req.body?.ids) ? req.body.ids : [];
  const ids = [...new Set(rawIds
    .map(v => parseInt(v, 10))
    .filter(v => Number.isInteger(v) && v > 0))];

  if (!ids.length) {
    return res.status(400).json({ error: 'No valid student ids provided' });
  }

  const r = await pool.query(
    'DELETE FROM students WHERE id = ANY($1::int[]) RETURNING id, exam_id',
    [ids]
  );
  if (!r.rows.length) return res.status(404).json({ error: 'Students not found' });

  const examIds = [...new Set(r.rows.map(x => x.exam_id))];
  const amcSync = {};
  for (const examId of examIds) {
    amcSync[examId] = await amcSvc.syncStudentsData(examId);
  }

  res.json({
    deletedIds: r.rows.map(x => x.id),
    deletedCount: r.rows.length,
    examIds,
    amcSync,
  });
});

// ── DELETE /api/students/:id ──────────────────────────────────────────────────
router.delete('/:id', async (req, res) => {
  const r = await pool.query(
    'DELETE FROM students WHERE id=$1 RETURNING id, exam_id',
    [req.params.id]
  );
  if (!r.rows.length) return res.status(404).json({ error: 'Student not found' });

  const deleted = r.rows[0];
  const amcSync = await amcSvc.syncStudentsData(deleted.exam_id);

  res.json({
    deleted: deleted.id,
    examId: deleted.exam_id,
    amcSync,
  });
});

module.exports = router;
