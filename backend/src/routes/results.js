/**
 * GET /api/results/:examId  – Résultats d'un examen
 */
const router = require('express').Router();
const multer = require('multer');
const { pool } = require('../db');
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { execFile } = require('child_process');
const amcSvc = require('../services/amcService');

const reloadUpload = multer({
  storage: multer.diskStorage({
    destination(req, _file, cb) {
      const scansDir = path.join(amcSvc.projectDir(req.params.examId), 'scans');
      fs.mkdir(scansDir, { recursive: true }, (err) => cb(err, scansDir));
    },
    filename(_req, file, cb) {
      const ext = path.extname(file.originalname || '').toLowerCase();
      const suffix = crypto.randomBytes(4).toString('hex');
      cb(null, `${Date.now()}-${suffix}-missing-page${ext}`);
    },
  }),
  limits: { fileSize: 50 * 1024 * 1024 },
  fileFilter(_req, file, cb) {
    const allowed = ['.pdf', '.jpg', '.jpeg', '.png', '.tif', '.tiff'];
    const ext = path.extname(file.originalname || '').toLowerCase();
    if (allowed.includes(ext)) return cb(null, true);
    cb(new Error(`File type not allowed: ${ext}`));
  },
});

function execFileAsync(cmd, args, opts = {}) {
  return new Promise((resolve, reject) => {
    execFile(cmd, args, opts, (err, stdout, stderr) => {
      if (err) {
        err.stdout = stdout;
        err.stderr = stderr;
        reject(err);
        return;
      }
      resolve({ stdout, stderr });
    });
  });
}

function toNum(v, fallback = null) {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

function mean(xs) {
  if (!xs.length) return null;
  return xs.reduce((a, b) => a + b, 0) / xs.length;
}

function median(xs) {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

function stddevPopulation(xs) {
  if (!xs.length) return null;
  const mu = mean(xs);
  if (!Number.isFinite(mu)) return null;
  const variance = xs.reduce((acc, x) => acc + (x - mu) ** 2, 0) / xs.length;
  return Math.sqrt(variance);
}

function buildHistogram(scores20) {
  const min = 0;
  const max = 20;
  const step = 2;
  const bins = [];

  for (let start = min; start < max; start += step) {
    bins.push({
      from: start,
      to: start + step,
      label: `${start}-${start + step}`,
      count: 0,
    });
  }

  for (const score of scores20) {
    const clamped = Math.max(min, Math.min(max, score));
    const idx = clamped === max
      ? bins.length - 1
      : Math.floor((clamped - min) / step);
    if (bins[idx]) bins[idx].count += 1;
  }

  return bins;
}

function normalizeText(v) {
  return String(v || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function namedDisplay(lastName, firstName, matricule) {
  const nom = String(lastName || '').trim();
  const prenom = String(firstName || '').trim();
  const mat = String(matricule || '').trim();
  const fullName = [nom, prenom].filter(Boolean).join(' ').trim();
  return `${fullName}${fullName ? ' - ' : ''}${mat}`;
}

function extractMatriculeFromAssoc(value) {
  const s = String(value || '').trim();
  if (!s) return null;
  // Ancien format : « Nom Prénom Num d’ordre: XXX ».
  const labelled = /(?:Mle|Num\s*examen|Num\s*d[’']ordre|N°\s*d[’']ordre)\s*:\s*([^/\s]+)/i.exec(s);
  if (labelled && labelled[1]) return labelled[1].trim();
  // Nouveau format : « Nom Prénom - XXX ».
  const parts = s.split(/\s+-\s+/);
  if (parts.length > 1) return parts[parts.length - 1].trim();
  return null;
}

function responseError(res, err) {
  res.status(err.status || 500).json({
    ok: false,
    error: err.message || 'Erreur serveur',
    stderr: err.stderr,
  });
}

async function getPdfPageCount(pdfPath) {
  const { stdout } = await execFileAsync('qpdf', ['--show-npages', pdfPath], {
    maxBuffer: 1024 * 1024,
  });
  const n = Number.parseInt(String(stdout || '').trim(), 10);
  return Number.isInteger(n) ? n : 0;
}

function findCopyDiagnostic(diagnostics, copyNumber, copySubnumber = 0) {
  const byKey = diagnostics?.byKey || {};
  return byKey[`${copyNumber}:${copySubnumber}`] || byKey[`${copyNumber}:0`] || null;
}

async function extractExpectedMissingPages({ examId, copyNumber, copySubnumber, pageNumbers }) {
  const dir = amcSvc.projectDir(examId);
  const examR = await pool.query('SELECT copy_mode FROM exams WHERE id=$1', [examId]);
  const copyMode = examR.rows[0]?.copy_mode === 'anonymous' ? 'anonymous' : 'named';
  const diagnostics = await loadCopyPageDiagnosticsFromAmc(examId);
  const diagnostic = findCopyDiagnostic(diagnostics, copyNumber, copySubnumber);
  const expectedPageCount = toNum(diagnostic?.expected_page_count, null);
  const mergedPdf = path.join(dir, 'copies_merged.pdf');
  const subjectPdf = path.join(dir, 'exam.pdf');

  let sourcePdf = null;
  let sourcePages = [];

  if (copyMode === 'named' && fs.existsSync(mergedPdf) && Number.isInteger(expectedPageCount) && expectedPageCount > 0) {
    sourcePdf = mergedPdf;
    sourcePages = pageNumbers.map((pageNumber) => ((copyNumber - 1) * expectedPageCount) + pageNumber);
  } else if (fs.existsSync(subjectPdf)) {
    sourcePdf = subjectPdf;
    sourcePages = pageNumbers;
  }

  if (!sourcePdf || !sourcePages.length || sourcePages.some((page) => !Number.isInteger(page) || page <= 0)) {
    throw Object.assign(new Error('Impossible de localiser la page attendue'), { status: 404 });
  }

  const pageCount = await getPdfPageCount(sourcePdf);
  if (sourcePages.some((page) => page > pageCount)) {
    throw Object.assign(new Error('Une page attendue est introuvable dans le PDF généré'), { status: 404 });
  }

  const outPath = path.join(
    os.tmpdir(),
    `amc_expected_pages_${examId}_${copyNumber}_${Date.now()}_${Math.random().toString(36).slice(2)}.pdf`
  );
  await execFileAsync('qpdf', ['--empty', '--pages', sourcePdf, sourcePages.join(','), '--', outPath], {
    maxBuffer: 2 * 1024 * 1024,
  });

  return { outPath, diagnostic, sourcePdf, sourcePages };
}

async function loadCopyPageDiagnosticsFromAmc(examId) {
  const examR = await pool.query(
    'SELECT amc_project_dir FROM exams WHERE id=$1',
    [examId]
  );
  const projectDir = examR.rows[0]?.amc_project_dir || '';
  if (!projectDir) return { source: 'unavailable', reason: 'missing_project_dir', byKey: {} };

  const dataDir = path.join(projectDir, 'data');
  const layoutDb = path.join(dataDir, 'layout.sqlite');
  const captureDb = path.join(dataDir, 'capture.sqlite');
  if (!fs.existsSync(layoutDb) || !fs.existsSync(captureDb)) {
    return { source: 'unavailable', reason: 'missing_amc_capture_or_layout', byKey: {} };
  }

  const pyPath = path.join(os.tmpdir(), `amc_pages_${Date.now()}_${Math.random().toString(36).slice(2)}.py`);
  const py = `import json
import sqlite3
import sys

layout_db = sys.argv[1]
capture_db = sys.argv[2]
mse_threshold = float(sys.argv[3])
out = {"ok": False, "reason": "unknown", "byKey": {}}

def table_exists(cur, schema, name):
    try:
        row = cur.execute(
            f"SELECT 1 FROM {schema}.sqlite_master WHERE type='table' AND name=?",
            (name,),
        ).fetchone()
        return row is not None
    except Exception:
        return False

try:
    con = sqlite3.connect(":memory:")
    con.row_factory = sqlite3.Row
    cur = con.cursor()
    cur.execute("ATTACH DATABASE ? AS layout", (layout_db,))
    cur.execute("ATTACH DATABASE ? AS capture", (capture_db,))

    if not table_exists(cur, "layout", "layout_page"):
        out["reason"] = "missing_layout_page"
        print(json.dumps(out))
        sys.exit(0)
    if not table_exists(cur, "capture", "capture_page"):
        out["reason"] = "missing_capture_page"
        print(json.dumps(out))
        sys.exit(0)

    expected_by_student = {}
    for r in cur.execute("SELECT student, page FROM layout.layout_page ORDER BY student, page"):
        student = int(r["student"]) if r["student"] is not None else 0
        page = int(r["page"]) if r["page"] is not None else None
        if page is None:
            continue
        expected_by_student.setdefault(student, set()).add(page)

    all_expected_sets = {}
    for pages in expected_by_student.values():
        key = tuple(sorted(pages))
        all_expected_sets[key] = all_expected_sets.get(key, 0) + 1
    template_pages = set()
    if all_expected_sets:
        template_pages = set(max(all_expected_sets.items(), key=lambda item: (item[1], len(item[0])))[0])

    captured = {}
    for r in cur.execute(
        """
        SELECT student, page, copy, src, mse, timestamp_auto, timestamp_manual
        FROM capture.capture_page
        WHERE timestamp_auto > 0 OR timestamp_manual > 0
        ORDER BY student, copy, page
        """
    ):
        student = int(r["student"]) if r["student"] is not None else 0
        page = int(r["page"]) if r["page"] is not None else None
        copy = int(r["copy"]) if r["copy"] is not None else 0
        if page is None:
            continue
        key = (student, copy)
        captured.setdefault(key, []).append({
            "page": page,
            "src": r["src"],
            "mse": float(r["mse"]) if r["mse"] is not None else None,
            "auto": int(r["timestamp_auto"] or 0),
            "manual": int(r["timestamp_manual"] or 0),
        })

    all_keys = set(captured.keys())
    for student in expected_by_student.keys():
        all_keys.add((student, 0))

    by_key = {}
    for student, copy in sorted(all_keys):
        expected = expected_by_student.get(student) or template_pages
        expected_pages = set(expected)
        captured_rows = captured.get((student, copy), [])
        captured_pages = {row["page"] for row in captured_rows}
        missing_pages = sorted(expected_pages - captured_pages)
        unexpected_pages = sorted(captured_pages - expected_pages)
        suspect_pages = []
        for row in captured_rows:
            mse = row.get("mse")
            if row.get("auto", 0) > 0 and mse is not None and mse > mse_threshold:
                suspect_pages.append({"page": row["page"], "mse": mse})

        has_issue = bool(missing_pages or unexpected_pages or suspect_pages)
        by_key[f"{student}:{copy}"] = {
            "source": "amc_capture",
            "student": student,
            "copy": copy,
            "expected_page_count": len(expected_pages),
            "expected_pages": sorted(expected_pages),
            "captured_pages": sorted(captured_pages),
            "missing_pages": missing_pages,
            "unexpected_pages": unexpected_pages,
            "suspect_pages": suspect_pages,
            "mse_threshold": mse_threshold,
            "status": "warning" if has_issue else "ok",
        }

    out = {"ok": True, "reason": None, "byKey": by_key}
    print(json.dumps(out))
except Exception as e:
    out["reason"] = str(e)
    print(json.dumps(out))
`;

  fs.writeFileSync(pyPath, py, 'utf-8');
  try {
    const { stdout } = await execFileAsync('python3', [pyPath, layoutDb, captureDb, '3.0'], {
      maxBuffer: 8 * 1024 * 1024,
    });
    const parsed = JSON.parse(stdout || '{}');
    if (!parsed.ok || !parsed.byKey) {
      return { source: 'unavailable', reason: parsed.reason || 'invalid_payload', byKey: {} };
    }
    return { source: 'amc_capture', reason: null, byKey: parsed.byKey };
  } catch (e) {
    return { source: 'unavailable', reason: e.message || 'python_exec_failed', byKey: {} };
  } finally {
    try { fs.unlinkSync(pyPath); } catch (_) {}
  }
}

function attachCopyPageDiagnostics(rows, diagnostics) {
  const byKey = diagnostics?.byKey || {};
  return rows.map((row) => {
    const student = toNum(row.copy_number, null);
    const copy = toNum(row.copy_subnumber, 0) ?? 0;
    const diagnostic = Number.isFinite(student)
      ? byKey[`${student}:${copy}`] || byKey[`${student}:0`] || null
      : null;
    return {
      ...row,
      copy_page_diagnostics: diagnostic || {
        source: diagnostics?.source || 'unavailable',
        reason: diagnostics?.reason || 'not_found_for_copy',
        status: 'unavailable',
        missing_pages: [],
        unexpected_pages: [],
        suspect_pages: [],
      },
    };
  });
}

async function loadResultRowsFromAmc(examId) {
  const examR = await pool.query(
    'SELECT amc_project_dir FROM exams WHERE id=$1',
    [examId]
  );
  const projectDir = examR.rows[0]?.amc_project_dir || '';
  if (!projectDir) return [];

  const scoringDb = path.join(projectDir, 'data', 'scoring.sqlite');
  const associationDb = path.join(projectDir, 'data', 'association.sqlite');
  if (!fs.existsSync(scoringDb)) return [];

  const pyPath = path.join(os.tmpdir(), `amc_marks_${Date.now()}_${Math.random().toString(36).slice(2)}.py`);
  const py = `import json
import os
import sqlite3
import sys

scoring_db = sys.argv[1]
association_db = sys.argv[2]
out = {"ok": False, "marks": [], "reason": "unknown"}

try:
    con = sqlite3.connect(scoring_db)
    con.row_factory = sqlite3.Row
    cur = con.cursor()
    tables = {r[0] for r in cur.execute("SELECT name FROM sqlite_master WHERE type='table'")}
    if "scoring_mark" not in tables:
        out["reason"] = "missing_scoring_mark"
        print(json.dumps(out))
        sys.exit(0)

    marks = []
    for r in cur.execute("SELECT student, copy, total, max, mark FROM scoring_mark WHERE student > 0 ORDER BY student, copy"):
        marks.append({
            "student": int(r["student"]) if r["student"] is not None else None,
            "copy": int(r["copy"]) if r["copy"] is not None else 0,
            "total": float(r["total"]) if r["total"] is not None else 0.0,
            "max": float(r["max"]) if r["max"] is not None else 0.0,
            "mark": float(r["mark"]) if r["mark"] is not None else None,
        })

    assoc = {}
    if os.path.exists(association_db):
        cona = sqlite3.connect(association_db)
        cona.row_factory = sqlite3.Row
        cura = cona.cursor()
        tables_a = {r[0] for r in cura.execute("SELECT name FROM sqlite_master WHERE type='table'")}
        if "association_association" in tables_a:
            for r in cura.execute("SELECT student, copy, manual, auto FROM association_association"):
                st = int(r["student"]) if r["student"] is not None else None
                cp = int(r["copy"]) if r["copy"] is not None else 0
                if st is None:
                    continue
                manual = r["manual"]
                auto = r["auto"]
                real = manual if manual not in (None, "", "NONE") else auto
                assoc[f"{st}:{cp}"] = real

    for m in marks:
        key = f"{m['student']}:{m['copy']}"
        key0 = f"{m['student']}:0"
        assoc_id = assoc.get(key)
        if assoc_id in (None, ""):
            assoc_id = assoc.get(key0)
        m["assoc_id"] = assoc_id

    out = {"ok": True, "marks": marks, "reason": None}
    print(json.dumps(out))
except Exception as e:
    out["reason"] = str(e)
    print(json.dumps(out))
`;

  fs.writeFileSync(pyPath, py, 'utf-8');
  try {
    const { stdout } = await execFileAsync('python3', [pyPath, scoringDb, associationDb], {
      maxBuffer: 8 * 1024 * 1024,
    });
    const parsed = JSON.parse(stdout || '{}');
    if (!parsed.ok || !Array.isArray(parsed.marks) || !parsed.marks.length) {
      return [];
    }

    // Copies annotées réellement générées par AMC (fichier <ID>-<copie>.pdf).
    const annotatedDir = path.join(projectDir, 'annotated');
    const annotatedCopies = new Set();
    if (fs.existsSync(annotatedDir)) {
      for (const file of fs.readdirSync(annotatedDir)) {
        if (file === 'all_corrected.pdf') continue;
        const match = /-(\d+)\.pdf$/i.exec(file);
        if (match) annotatedCopies.add(Number(match[1]));
      }
    }

    const sR = await pool.query(
      `SELECT id, last_name, first_name, matricule
       FROM students
       WHERE exam_id=$1`,
      [examId]
    );

    const byMatricule = new Map();
    const byFullName = new Map();
    const byDisplay = new Map();
    for (const s of sR.rows) {
      const matNorm = normalizeText(s.matricule);
      if (matNorm) byMatricule.set(matNorm, s);
      const fullNorm = normalizeText(`${s.last_name || ''} ${s.first_name || ''}`);
      if (fullNorm) byFullName.set(fullNorm, s);
      const dispNorm = normalizeText(namedDisplay(s.last_name, s.first_name, s.matricule));
      if (dispNorm) byDisplay.set(dispNorm, s);
    }

    const rows = parsed.marks.map((m) => {
      const assocId = String(m.assoc_id || '').trim();
      let student = null;

      const extractedMatricule = extractMatriculeFromAssoc(assocId);
      if (extractedMatricule) {
        student = byMatricule.get(normalizeText(extractedMatricule)) || null;
      }
      if (!student && assocId) {
        student = byMatricule.get(normalizeText(assocId)) || null;
      }
      if (!student && assocId) {
        student = byDisplay.get(normalizeText(assocId)) || null;
      }
      if (!student && assocId) {
        const cleaned = assocId
          .replace(/\s*(?:Mle|Num\s*examen|Num\s*d[’']ordre|N°\s*d[’']ordre)\s*:.*$/i, '')
          .split(/\s+-\s+/)[0]
          .trim();
        student = byFullName.get(normalizeText(cleaned)) || null;
      }

      const totalScore = toNum(m.total, 0);
      const maxScore = toNum(m.max, 0);

      const fallbackName = assocId
        ? assocId
            .replace(/\s*(?:Mle|Num\s*examen|Num\s*d[’']ordre|N°\s*d[’']ordre)\s*:.*$/i, '')
            .split(/\s+-\s+/)[0]
            .trim()
        : '';

      return {
        id: null,
        exam_id: Number(examId),
        student_id: student?.id ?? null,
        db_student_id: student?.id ?? null,
        matricule: student?.matricule || extractedMatricule || null,
        student_matricule: student?.matricule || extractedMatricule || null,
        copy_number: toNum(m.student, null),
        copy_subnumber: toNum(m.copy, 0),
        total_score: totalScore,
        max_score: maxScore,
        corrected_at: null,
        last_name: student?.last_name || fallbackName || null,
        first_name: student?.first_name || null,
        score_20: maxScore > 0 ? (totalScore / maxScore) * 20 : totalScore,
        pct: maxScore > 0 ? (totalScore / maxScore) * 100 : null,
        annotated_pdf: annotatedCopies.has(Number(m.student))
          ? `/api/backend/amc/${examId}/download-corrected/${m.student}`
          : null,
      };
    });

    rows.sort((a, b) => {
      const la = `${a.last_name || ''}`.trim();
      const lb = `${b.last_name || ''}`.trim();
      const cmpLast = la.localeCompare(lb, 'fr');
      if (cmpLast !== 0) return cmpLast;
      const fa = `${a.first_name || ''}`.trim();
      const fb = `${b.first_name || ''}`.trim();
      const cmpFirst = fa.localeCompare(fb, 'fr');
      if (cmpFirst !== 0) return cmpFirst;
      return Number(a.copy_number || 0) - Number(b.copy_number || 0);
    });

    return rows;
  } catch (_) {
    return [];
  } finally {
    try { fs.unlinkSync(pyPath); } catch (_) {}
  }
}

async function fetchResultRows(examId) {
  const diagnostics = await loadCopyPageDiagnosticsFromAmc(examId);
  const amcRows = await loadResultRowsFromAmc(examId);
  if (amcRows.length) {
    return attachCopyPageDiagnostics(amcRows, diagnostics);
  }

  const r = await pool.query(
    `SELECT
       r.*,
       s.id AS db_student_id,
       s.last_name,
       s.first_name,
       s.matricule AS student_matricule
     FROM results r
     LEFT JOIN students s ON s.exam_id=$1 AND s.matricule=r.matricule
     WHERE r.exam_id=$1
     ORDER BY
       COALESCE(s.last_name, '') ASC,
       COALESCE(s.first_name, '') ASC,
       COALESCE(r.matricule, '') ASC,
       r.id ASC`,
    [examId]
  );

  if (!r.rows.length) {
    return [];
  }

  const rows = r.rows.map((row) => {
    const totalScore = toNum(row.total_score, 0);
    const maxScore = toNum(row.max_score, 0);
    const score20 = maxScore > 0 ? (totalScore / maxScore) * 20 : totalScore;
    return {
      ...row,
      total_score: totalScore,
      max_score: maxScore,
      score_20: score20,
      pct: maxScore > 0 ? (totalScore / maxScore) * 100 : null,
      matricule: row.matricule || row.student_matricule || null,
    };
  });
  return attachCopyPageDiagnostics(rows, diagnostics);
}

function parseDbQuestionId(title) {
  const m = /^Q(\d+)$/.exec(String(title || '').trim());
  if (!m) return null;
  const n = Number(m[1]);
  return Number.isFinite(n) ? n : null;
}

async function loadQuestionStatsFromAmc(examId) {
  const examR = await pool.query(
    'SELECT amc_project_dir FROM exams WHERE id=$1',
    [examId]
  );
  const projectDir = examR.rows[0]?.amc_project_dir || '';
  if (!projectDir) {
    return { source: 'unavailable', reason: 'missing_project_dir', items: [] };
  }

  const scoringDb = path.join(projectDir, 'data', 'scoring.sqlite');
  if (!fs.existsSync(scoringDb)) {
    return { source: 'unavailable', reason: 'missing_scoring_sqlite', items: [] };
  }

  const pyPath = path.join(os.tmpdir(), `amc_qstats_${Date.now()}_${Math.random().toString(36).slice(2)}.py`);
  const py = `import json
import sqlite3
import sys

db_path = sys.argv[1]
out = {"ok": False, "items": [], "reason": "unknown"}

try:
    con = sqlite3.connect(db_path)
    con.row_factory = sqlite3.Row
    cur = con.cursor()

    tables = {r[0] for r in cur.execute("SELECT name FROM sqlite_master WHERE type='table'")}
    if "scoring_score" not in tables:
        out["reason"] = "missing_scoring_score"
        print(json.dumps(out))
        sys.exit(0)

    title_map = {}
    if "scoring_title" in tables:
        for r in cur.execute("SELECT question, title FROM scoring_title"):
            try:
                title_map[int(r["question"])] = r["title"]
            except Exception:
                pass

    grouped = {}
    for r in cur.execute("SELECT question, score, max FROM scoring_score"):
        try:
            q = int(r["question"])
        except Exception:
            continue
        score = float(r["score"]) if r["score"] is not None else 0.0
        maxv = float(r["max"]) if r["max"] is not None else None

        if q not in grouped:
            grouped[q] = {"scores": [], "maxes": [], "ratios": []}
        grouped[q]["scores"].append(score)
        grouped[q]["maxes"].append(maxv)
        if maxv is not None and abs(maxv) > 1e-12:
            grouped[q]["ratios"].append(score / maxv)

    items = []
    for q in sorted(grouped.keys()):
        g = grouped[q]
        scores = g["scores"]
        maxes = g["maxes"]
        ratios = g["ratios"]
        n = len(scores)
        if n == 0:
            continue

        mean_score = sum(scores) / n
        var_score = sum((x - mean_score) ** 2 for x in scores) / n
        std_score = var_score ** 0.5
        min_score = min(scores)
        max_score = max(scores)

        valid_ratios = [x for x in ratios if x is not None]
        mean_ratio = (sum(valid_ratios) / len(valid_ratios)) if valid_ratios else None
        var_ratio = (
            sum((x - mean_ratio) ** 2 for x in valid_ratios) / len(valid_ratios)
            if valid_ratios and mean_ratio is not None
            else None
        )

        all_zero = all(abs(s) <= 1e-12 for s in scores)
        all_max = False
        if all(m is not None for m in maxes):
            all_max = all(abs(s - m) <= 1e-12 for s, m in zip(scores, maxes))

        tags = []
        if all_zero or all_max:
            tags.append("mal_posed")
        else:
            if mean_ratio is not None and mean_ratio >= 0.75:
                tags.append("easy")
            if mean_ratio is not None and mean_ratio <= 0.35:
                tags.append("hard")
            if var_ratio is not None and var_ratio >= 0.04:
                tags.append("discriminant")
            if not tags:
                tags.append("neutral")

        items.append({
            "question": q,
            "title": title_map.get(q),
            "n": n,
            "mean_score": mean_score,
            "variance_score": var_score,
            "stddev_score": std_score,
            "min_score": min_score,
            "max_score_observed": max_score,
            "mean_ratio": mean_ratio,
            "variance_ratio": var_ratio,
            "mean_score_20": (mean_ratio * 20.0) if mean_ratio is not None else None,
            "all_zero": all_zero,
            "all_max": all_max,
            "tags": tags,
        })

    out = {"ok": True, "items": items, "reason": None}
    print(json.dumps(out))
except Exception as e:
    out["reason"] = str(e)
    print(json.dumps(out))
`;

  fs.writeFileSync(pyPath, py, 'utf-8');
  try {
    const { stdout } = await execFileAsync('python3', [pyPath, scoringDb], {
      maxBuffer: 8 * 1024 * 1024,
    });
    const parsed = JSON.parse(stdout || '{}');
    if (!parsed.ok || !Array.isArray(parsed.items)) {
      return { source: 'unavailable', reason: parsed.reason || 'invalid_payload', items: [] };
    }

    const qR = await pool.query(
      `SELECT id, question_number, wording
       FROM questions
       WHERE exam_id=$1
       ORDER BY question_number, id`,
      [examId]
    );
    const byId = new Map(qR.rows.map((q) => [Number(q.id), q]));

    const items = parsed.items
      .map((it) => {
        const dbId = parseDbQuestionId(it.title);
        const q = dbId ? byId.get(dbId) : null;
        return {
          ...it,
          db_question_id: dbId || null,
          question_number: q?.question_number ?? null,
          wording: q?.wording ?? null,
          label: q?.question_number != null
            ? `Q${q.question_number}`
            : (it.title || `#${it.question}`),
        };
      })
      .sort((a, b) => {
        const aq = Number.isFinite(Number(a.question_number)) ? Number(a.question_number) : Number.MAX_SAFE_INTEGER;
        const bq = Number.isFinite(Number(b.question_number)) ? Number(b.question_number) : Number.MAX_SAFE_INTEGER;
        if (aq !== bq) return aq - bq;
        return String(a.label || '').localeCompare(String(b.label || ''));
      });

    return { source: 'amc_sqlite', reason: null, items };
  } catch (e) {
    return { source: 'unavailable', reason: e.message || 'python_exec_failed', items: [] };
  } finally {
    try { fs.unlinkSync(pyPath); } catch (_) {}
  }
}

router.get('/:examId/analytics', async (req, res) => {
  const examId = Number(req.params.examId);
  const passScore = toNum(req.query.pass_score, 10);
  const threshold = Number.isFinite(passScore) ? Math.max(0, Math.min(20, passScore)) : 10;

  const rows = await fetchResultRows(examId);
  const scores20 = rows
    .map((r) => toNum(r.score_20, null))
    .filter((n) => Number.isFinite(n));

  const globalStats = {
    count: rows.length,
    average: mean(scores20),
    median: median(scores20),
    stddev: stddevPopulation(scores20),
    min: scores20.length ? Math.min(...scores20) : null,
    max: scores20.length ? Math.max(...scores20) : null,
    pass_score: threshold,
    pass_rate: scores20.length
      ? (scores20.filter((s) => s >= threshold).length / scores20.length) * 100
      : null,
    distribution: buildHistogram(scores20),
  };

  const ranking = [...rows]
    .sort((a, b) => {
      const sa = toNum(a.score_20, -Infinity);
      const sb = toNum(b.score_20, -Infinity);
      if (sb !== sa) return sb - sa;
      const la = `${a.last_name || ''} ${a.first_name || ''}`.trim();
      const lb = `${b.last_name || ''} ${b.first_name || ''}`.trim();
      return la.localeCompare(lb, 'fr');
    })
    .map((r, idx) => ({ rank: idx + 1, ...r }));

  const questionStats = await loadQuestionStatsFromAmc(examId);

  res.json({
    results: rows,
    global_stats: globalStats,
    ranking,
    question_stats: questionStats.items,
    question_stats_source: questionStats.source,
    question_stats_reason: questionStats.reason,
  });
});

router.get('/:examId/missing-pages/preview', async (req, res) => {
  let outPath = null;
  try {
    const examId = Number(req.params.examId);
    const copyNumber = toNum(req.query?.copy_number, null);
    const copySubnumber = toNum(req.query?.copy_subnumber, 0) ?? 0;
    const pageNumber = toNum(req.query?.page_number, null);
    const pageNumbers = String(req.query?.page_numbers || '')
      .split(',')
      .map((page) => toNum(page, null))
      .filter((page) => Number.isInteger(page) && page > 0);
    if (Number.isInteger(pageNumber) && pageNumber > 0 && !pageNumbers.includes(pageNumber)) {
      pageNumbers.push(pageNumber);
    }

    if (!Number.isInteger(examId) || examId <= 0) {
      throw Object.assign(new Error('Identifiant examen invalide'), { status: 400 });
    }
    if (!Number.isInteger(copyNumber) || copyNumber <= 0) {
      throw Object.assign(new Error('Numéro de copie invalide'), { status: 400 });
    }
    if (!pageNumbers.length) {
      throw Object.assign(new Error('Aucune page valide à prévisualiser'), { status: 400 });
    }

    const extracted = await extractExpectedMissingPages({
      examId,
      copyNumber,
      copySubnumber,
      pageNumbers,
    });
    outPath = extracted.outPath;

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `inline; filename="copie_${copyNumber}_pages_${pageNumbers.join('_')}.pdf"`
    );
    res.sendFile(outPath, (err) => {
      try { fs.unlinkSync(outPath); } catch (_) {}
      if (err && !res.headersSent) responseError(res, err);
    });
  } catch (err) {
    if (outPath) {
      try { fs.unlinkSync(outPath); } catch (_) {}
    }
    responseError(res, err);
  }
});

router.post('/:examId/missing-pages/reload', reloadUpload.single('page'), async (req, res) => {
  const uploadedPath = req.file?.path || null;
  let insertedScan = null;

  try {
    const examId = Number(req.params.examId);
    const copyNumber = toNum(req.body?.copy_number, null);
    const copySubnumber = toNum(req.body?.copy_subnumber, 0) ?? 0;
    const pageNumber = toNum(req.body?.page_number, null);
    const matricule = String(req.body?.matricule || '').trim() || null;

    if (!Number.isInteger(examId) || examId <= 0) {
      throw Object.assign(new Error('Identifiant examen invalide'), { status: 400 });
    }
    if (!Number.isInteger(copyNumber) || copyNumber <= 0) {
      throw Object.assign(new Error('Numéro de copie invalide'), { status: 400 });
    }
    if (!Number.isInteger(pageNumber) || pageNumber <= 0) {
      throw Object.assign(new Error('Numéro de page invalide'), { status: 400 });
    }
    if (!req.file) {
      throw Object.assign(new Error('Aucun fichier de page fourni'), { status: 400 });
    }

    const examCheck = await pool.query('SELECT id FROM exams WHERE id=$1', [examId]);
    if (!examCheck.rows.length) {
      throw Object.assign(new Error('Examen introuvable'), { status: 404 });
    }

    const beforeDiagnostics = await loadCopyPageDiagnosticsFromAmc(examId);
    const beforeByKey = beforeDiagnostics?.byKey || {};
    const beforeDiagnostic = beforeByKey[`${copyNumber}:${copySubnumber}`]
      || beforeByKey[`${copyNumber}:0`]
      || null;
    const wasMissing = beforeDiagnostic?.missing_pages?.includes(pageNumber) ?? null;
    const warning = wasMissing === false
      ? 'Cette page n’était plus marquée comme manquante avant le rechargement.'
      : null;

    const analyse = await amcSvc.analyseScanFiles(examId, [uploadedPath], {
      progressionId: `reload-${copyNumber}-${pageNumber}`,
    });

    const analysedDiagnostics = await loadCopyPageDiagnosticsFromAmc(examId);
    const analysedDiagnostic = findCopyDiagnostic(analysedDiagnostics, copyNumber, copySubnumber);
    if (!analysedDiagnostic || analysedDiagnostic.missing_pages?.includes(pageNumber)) {
      const err = Object.assign(
        new Error(
          `La page ${pageNumber} reste manquante après analyse. Vérifiez que le fichier rechargé correspond bien à la page ${pageNumber} de la copie ${copyNumber}, avec les repères AMC visibles.`
        ),
        { status: 422, stdout: analyse.stdout, stderr: analyse.stderr }
      );
      throw err;
    }

    const inserted = await pool.query(
      `INSERT INTO scans(exam_id, filename, upload_path, validation_status)
       VALUES($1,$2,$3,$4) RETURNING *`,
      [examId, req.file.originalname, uploadedPath, 'skipped']
    );
    insertedScan = inserted.rows[0];

    const note = await amcSvc.noteExam(examId);

    let association = null;
    try {
      association = await amcSvc.associateStudents(examId);
    } catch (e) {
      association = { ok: false, error: e.message, stderr: e.stderr };
    }

    const annotate = await amcSvc.annotate(examId);

    let exportOds = null;
    let exportCsv = null;
    try {
      exportOds = await amcSvc.exportResults(examId, 'ods');
    } catch (e) {
      exportOds = { ok: false, error: e.message, stderr: e.stderr };
    }
    try {
      exportCsv = await amcSvc.exportResults(examId, 'csv');
    } catch (e) {
      exportCsv = { ok: false, error: e.message, stderr: e.stderr };
    }

    const afterDiagnostics = await loadCopyPageDiagnosticsFromAmc(examId);
    const afterByKey = afterDiagnostics?.byKey || {};
    const afterDiagnostic = afterByKey[`${copyNumber}:${copySubnumber}`]
      || afterByKey[`${copyNumber}:0`]
      || null;

    res.json({
      ok: true,
      copy_number: copyNumber,
      copy_subnumber: copySubnumber,
      page_number: pageNumber,
      matricule,
      warning,
      scan: insertedScan,
      diagnostic_before: beforeDiagnostic,
      diagnostic_after: afterDiagnostic,
      steps: {
        analyse,
        note,
        association,
        annotate,
        exportOds,
        exportCsv,
      },
    });
  } catch (err) {
    if (uploadedPath && (!insertedScan || [400, 404].includes(err.status || 500))) {
      try { fs.unlinkSync(uploadedPath); } catch (_) {}
    }
    responseError(res, err);
  }
});

router.get('/:examId', async (req, res) => {
  const rows = await fetchResultRows(req.params.examId);
  res.json(rows);
});

module.exports = router;
