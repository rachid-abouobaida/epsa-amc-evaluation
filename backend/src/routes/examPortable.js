/**
 * Portable exam routes
 *
 * GET  /api/exams/:examId/export-portable?format=zip|tar
 * POST /api/exams/import-portable  (multipart/form-data, field: archive)
 */
const router = require('express').Router()
const fs = require('fs')
const path = require('path')
const archiver = require('archiver')
const multer = require('multer')
const { execFile } = require('child_process')
const { promisify } = require('util')
const { pool } = require('../db')

const execFileAsync = promisify(execFile)
const AMC_PROJECTS_DIR = process.env.AMC_PROJECTS_DIR || '/amc-projects'
const PORTABLE_IMPORT_MAX_FILE_SIZE_MB = Math.max(
  1,
  parseInt(process.env.PORTABLE_IMPORT_MAX_FILE_SIZE_MB || '10240', 10) || 10240
)
const PORTABLE_IMPORT_TMP_DIR = process.env.PORTABLE_IMPORT_TMP_DIR
  || path.join(AMC_PROJECTS_DIR, '_tmp', 'portable-imports')
const IMPORT_TMP_DIR = PORTABLE_IMPORT_TMP_DIR

if (!fs.existsSync(IMPORT_TMP_DIR)) fs.mkdirSync(IMPORT_TMP_DIR, { recursive: true })

const importUpload = multer({
  dest: IMPORT_TMP_DIR,
  limits: { fileSize: PORTABLE_IMPORT_MAX_FILE_SIZE_MB * 1024 * 1024 },
})

function slugify(str) {
  return String(str || 'exam')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '')
    .slice(0, 64) || 'exam'
}

function normalizeRelPath(p) {
  return String(p || '').replace(/\\/g, '/').replace(/^\/+/, '')
}

function safeJoin(baseDir, relPath) {
  const rel = normalizeRelPath(relPath)
  if (!rel) return null
  if (rel.includes('\0')) return null
  const parts = rel.split('/').filter(Boolean)
  if (parts.some(part => part === '..')) return null
  if (/^[A-Za-z]:/.test(rel)) return null
  const target = path.resolve(baseDir, rel)
  const base = path.resolve(baseDir)
  if (target !== base && !target.startsWith(base + path.sep)) return null
  return target
}

function detectArchiveFormat(fileName, hinted) {
  const h = String(hinted || '').toLowerCase()
  if (h === 'zip' || h === 'tar') return h
  const name = String(fileName || '').toLowerCase()
  if (name.endsWith('.zip')) return 'zip'
  if (name.endsWith('.tar')) return 'tar'
  return null
}

async function listArchiveEntries(archivePath, format) {
  if (format === 'zip') {
    const { stdout } = await execFileAsync('unzip', ['-Z', '-1', archivePath], { maxBuffer: 20 * 1024 * 1024 })
    return String(stdout || '').split(/\r?\n/).map(s => s.trim()).filter(Boolean)
  }
  const { stdout } = await execFileAsync('tar', ['-tf', archivePath], { maxBuffer: 20 * 1024 * 1024 })
  return String(stdout || '').split(/\r?\n/).map(s => s.trim()).filter(Boolean)
}

function validateArchiveEntries(entries) {
  for (const rawEntry of entries) {
    const entry = normalizeRelPath(rawEntry)
    if (!entry) continue
    if (entry.includes('\0')) throw new Error(`Archive entry invalide: ${rawEntry}`)
    if (entry.startsWith('/')) throw new Error(`Archive entry absolue interdite: ${rawEntry}`)
    if (/^[A-Za-z]:/.test(entry)) throw new Error(`Archive entry invalide: ${rawEntry}`)
    const parts = entry.split('/')
    if (parts.some(p => p === '..')) throw new Error(`Archive entry dangereuse: ${rawEntry}`)
  }
}

async function extractArchive(archivePath, format, outputDir) {
  if (format === 'zip') {
    await execFileAsync('unzip', ['-q', archivePath, '-d', outputDir], { maxBuffer: 50 * 1024 * 1024 })
    return
  }
  await execFileAsync('tar', ['-xf', archivePath, '-C', outputDir], { maxBuffer: 50 * 1024 * 1024 })
}

function findFileRecursive(dir, fileName, depth = 0) {
  if (depth > 6) return null
  const items = fs.existsSync(dir) ? fs.readdirSync(dir, { withFileTypes: true }) : []
  for (const item of items) {
    const full = path.join(dir, item.name)
    if (item.isFile() && item.name === fileName) return full
  }
  for (const item of items) {
    if (!item.isDirectory()) continue
    const found = findFileRecursive(path.join(dir, item.name), fileName, depth + 1)
    if (found) return found
  }
  return null
}

function toVectorLiteral(embedding) {
  if (!embedding) return null
  if (Array.isArray(embedding)) {
    const vals = embedding.map(Number).filter(Number.isFinite)
    if (!vals.length) return null
    return `[${vals.join(',')}]`
  }
  const text = String(embedding).trim()
  if (!text) return null
  if (text.startsWith('[') && text.endsWith(']')) return text
  return null
}

function normalizeJsonField(value, fallback) {
  if (value === null || value === undefined) return fallback
  if (typeof value === 'string') {
    try { return JSON.parse(value) } catch (_) { return fallback }
  }
  if (typeof value === 'object') return value
  return fallback
}

function copyDirectorySafe(srcDir, dstDir) {
  if (!fs.existsSync(srcDir)) return
  fs.mkdirSync(dstDir, { recursive: true })
  const entries = fs.readdirSync(srcDir, { withFileTypes: true })
  for (const entry of entries) {
    const srcPath = path.join(srcDir, entry.name)
    const dstPath = path.join(dstDir, entry.name)
    const stat = fs.lstatSync(srcPath)
    if (stat.isSymbolicLink()) continue
    if (stat.isDirectory()) {
      copyDirectorySafe(srcPath, dstPath)
      continue
    }
    if (stat.isFile()) {
      fs.mkdirSync(path.dirname(dstPath), { recursive: true })
      fs.copyFileSync(srcPath, dstPath)
    }
  }
}

async function upsertSubject(client, name) {
  const r = await client.query(
    `INSERT INTO subjects(name) VALUES($1)
     ON CONFLICT(name) DO UPDATE SET name=EXCLUDED.name
     RETURNING id`,
    [name]
  )
  return r.rows[0].id
}

async function upsertTeacher(client, fullName, email) {
  if (email) {
    const r = await client.query(
      `INSERT INTO teachers(full_name, email) VALUES($1,$2)
       ON CONFLICT(email) DO UPDATE SET full_name=EXCLUDED.full_name
       RETURNING id`,
      [fullName, email]
    )
    return r.rows[0].id
  }
  const r = await client.query('INSERT INTO teachers(full_name) VALUES($1) RETURNING id', [fullName])
  return r.rows[0].id
}

router.get('/:examId/export-portable', async (req, res) => {
  const examId = parseInt(req.params.examId, 10)
  if (!Number.isInteger(examId) || examId <= 0) {
    return res.status(400).json({ error: 'examId invalide' })
  }

  const format = detectArchiveFormat('', req.query.format) || 'zip'
  if (!['zip', 'tar'].includes(format)) {
    return res.status(400).json({ error: 'Format invalide. Utilisez zip ou tar.' })
  }

  const examRes = await pool.query(
    `SELECT e.*, s.name AS subject_name, t.full_name AS teacher_name, t.email AS teacher_email
     FROM exams e
     LEFT JOIN subjects s ON s.id = e.subject_id
     LEFT JOIN teachers t ON t.id = e.teacher_id
     WHERE e.id = $1`,
    [examId]
  )
  if (!examRes.rows.length) return res.status(404).json({ error: 'Exam not found' })

  const exam = examRes.rows[0]
  const projectDir = path.join(AMC_PROJECTS_DIR, `exam_${examId}`)
  const hasProjectDir = fs.existsSync(projectDir)

  const [students, questions, answers, scans, results, chunks] = await Promise.all([
    pool.query('SELECT * FROM students WHERE exam_id=$1 ORDER BY id', [examId]),
    pool.query('SELECT * FROM questions WHERE exam_id=$1 ORDER BY question_number, id', [examId]),
    pool.query(
      `SELECT a.* FROM answers a
       JOIN questions q ON q.id=a.question_id
       WHERE q.exam_id=$1
       ORDER BY a.question_id, a.answer_letter`,
      [examId]
    ),
    pool.query('SELECT * FROM scans WHERE exam_id=$1 ORDER BY uploaded_at, id', [examId]),
    pool.query('SELECT * FROM results WHERE exam_id=$1 ORDER BY id', [examId]),
    pool.query(
      `SELECT id, exam_id, filename, chunk_index, content, embedding::text AS embedding, created_at
       FROM course_chunks
       WHERE exam_id=$1
       ORDER BY filename, chunk_index, id`,
      [examId]
    ),
  ])

  const scansPayload = scans.rows.map(s => {
    const rel = hasProjectDir && s.upload_path
      ? normalizeRelPath(path.relative(projectDir, s.upload_path))
      : null
    const relativeUploadPath = rel && !rel.startsWith('..') ? rel : null
    return {
      ...s,
      relative_upload_path: relativeUploadPath,
    }
  })

  const portable = {
    manifest: {
      kind: 'amc-portable-exam',
      schema_version: 1,
      exported_at: new Date().toISOString(),
      format,
      source_exam_id: examId,
      has_project_dir: hasProjectDir,
    },
    exam: {
      ...exam,
      subject_name: exam.subject_name || null,
      teacher_name: exam.teacher_name || null,
      teacher_email: exam.teacher_email || null,
    },
    students: students.rows,
    questions: questions.rows,
    answers: answers.rows,
    scans: scansPayload,
    results: results.rows,
    course_chunks: chunks.rows,
  }

  const dateTag = new Date().toISOString().slice(0, 10)
  const baseName = `exam_${examId}_${slugify(exam.title)}_${dateTag}`
  const archiveName = `${baseName}.${format}`

  res.setHeader('Content-Type', format === 'zip' ? 'application/zip' : 'application/x-tar')
  res.setHeader('Content-Disposition', `attachment; filename="${archiveName}"`)

  const archive = archiver(format === 'zip' ? 'zip' : 'tar', format === 'zip' ? { zlib: { level: 9 } } : {})
  archive.on('error', (err) => {
    if (!res.headersSent) {
      res.status(500).json({ error: err.message })
    } else {
      res.destroy(err)
    }
  })

  archive.pipe(res)
  archive.append(JSON.stringify(portable, null, 2), { name: 'portable_exam.json' })
  if (hasProjectDir) archive.directory(projectDir, 'project')
  archive.finalize()
})

router.post('/import-portable', importUpload.single('archive'), async (req, res) => {
  const archivePath = req.file?.path
  const originalName = req.file?.originalname || ''
  if (!archivePath) return res.status(400).json({ error: 'Aucune archive fournie' })

  let extractDir = null
  let newProjectDir = null
  let newExamId = null
  let client = null

  try {
    const format = detectArchiveFormat(originalName, req.body?.format)
    if (!format) return res.status(400).json({ error: 'Archive non supportée. Formats acceptés: .zip, .tar' })

    const entries = await listArchiveEntries(archivePath, format)
    validateArchiveEntries(entries)

    extractDir = fs.mkdtempSync(path.join(IMPORT_TMP_DIR, 'amc_exam_extract_'))
    await extractArchive(archivePath, format, extractDir)

    const portablePath = findFileRecursive(extractDir, 'portable_exam.json')
    if (!portablePath) {
      return res.status(400).json({ error: 'portable_exam.json introuvable dans l\'archive' })
    }

    const portable = JSON.parse(fs.readFileSync(portablePath, 'utf-8'))
    if (!portable || !portable.exam || !portable.exam.title) {
      return res.status(400).json({ error: 'Contenu portable invalide (exam.title manquant)' })
    }

    const sourceExam = portable.exam
    const sourceStudents = Array.isArray(portable.students) ? portable.students : []
    const sourceQuestions = Array.isArray(portable.questions) ? portable.questions : []
    const sourceAnswers = Array.isArray(portable.answers) ? portable.answers : []
    const sourceScans = Array.isArray(portable.scans) ? portable.scans : []
    const sourceResults = Array.isArray(portable.results) ? portable.results : []
    const sourceChunks = Array.isArray(portable.course_chunks) ? portable.course_chunks : []

    const projectSourceDir = path.join(path.dirname(portablePath), 'project')
    const hasProjectSource = fs.existsSync(projectSourceDir) && fs.statSync(projectSourceDir).isDirectory()

    client = await pool.connect()
    await client.query('BEGIN')

    let subjectId = null
    if (sourceExam.subject_name) subjectId = await upsertSubject(client, sourceExam.subject_name)

    let teacherId = null
    if (sourceExam.teacher_name) {
      teacherId = await upsertTeacher(client, sourceExam.teacher_name, sourceExam.teacher_email || null)
    }

    const insExam = await client.query(
      `INSERT INTO exams(
         title, subject_id, teacher_id, status, amc_project_dir, assoc_key, language,
         exam_date, duration_minutes, copy_mode, show_controllers_box,
         page_margin_top_mm, page_margin_bottom_mm, page_margin_left_mm, page_margin_right_mm,
         question_columns, show_question_column_separator, show_question_separator,
         shuffle_questions_and_choices, students_sort_column, students_sort_direction
       )
       VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21)
       RETURNING id`,
      [
        sourceExam.title,
        subjectId,
        teacherId,
        sourceExam.status || 'draft',
        null,
        sourceExam.assoc_key || 'matricule',
        ['fr', 'ar'].includes(sourceExam.language) ? sourceExam.language : 'fr',
        sourceExam.exam_date || null,
        Number.isFinite(Number(sourceExam.duration_minutes)) ? Number(sourceExam.duration_minutes) : null,
        sourceExam.copy_mode === 'anonymous' ? 'anonymous' : 'named',
        sourceExam.show_controllers_box !== false,
        Number.isFinite(Number(sourceExam.page_margin_top_mm)) ? Number(sourceExam.page_margin_top_mm) : 25,
        Number.isFinite(Number(sourceExam.page_margin_bottom_mm)) ? Number(sourceExam.page_margin_bottom_mm) : 25,
        Number.isFinite(Number(sourceExam.page_margin_left_mm)) ? Number(sourceExam.page_margin_left_mm) : 15,
        Number.isFinite(Number(sourceExam.page_margin_right_mm)) ? Number(sourceExam.page_margin_right_mm) : 15,
        Number.isFinite(Number(sourceExam.question_columns)) ? Number(sourceExam.question_columns) : 1,
        sourceExam.show_question_column_separator === true,
        sourceExam.show_question_separator === true,
        sourceExam.shuffle_questions_and_choices !== false,
        sourceExam.students_sort_column || 'sort_order_index',
        sourceExam.students_sort_direction === 'desc' ? 'desc' : 'asc',
      ]
    )

    newExamId = insExam.rows[0].id
    newProjectDir = path.join(AMC_PROJECTS_DIR, `exam_${newExamId}`)
    fs.mkdirSync(newProjectDir, { recursive: true })
    if (hasProjectSource) copyDirectorySafe(projectSourceDir, newProjectDir)

    await client.query('UPDATE exams SET amc_project_dir=$1 WHERE id=$2', [newProjectDir, newExamId])

    const studentIdMap = new Map()
    const studentIdByMatricule = new Map()
    let importedStudents = 0
    for (const s of sourceStudents) {
      const matricule = String(s.matricule || s.assoc_code || '').trim()
      if (!matricule) continue
      const ins = await client.query(
        `INSERT INTO students(exam_id, last_name, first_name, matricule, assoc_code, sort_value, sort_order_index)
         VALUES($1,$2,$3,$4,$5,$6,$7)
         ON CONFLICT(exam_id, matricule) DO UPDATE SET
           last_name=EXCLUDED.last_name,
           first_name=EXCLUDED.first_name,
           assoc_code=EXCLUDED.assoc_code,
           sort_value=EXCLUDED.sort_value,
           sort_order_index=EXCLUDED.sort_order_index
         RETURNING id, matricule`,
        [
          newExamId,
          s.last_name || '',
          s.first_name || '',
          matricule,
          s.assoc_code || matricule,
          s.sort_value || '',
          Number.isFinite(Number(s.sort_order_index)) ? Number(s.sort_order_index) : importedStudents + 1,
        ]
      )
      const newStudentId = ins.rows[0].id
      importedStudents++
      if (Number.isFinite(Number(s.id))) studentIdMap.set(Number(s.id), newStudentId)
      studentIdByMatricule.set(ins.rows[0].matricule, newStudentId)
    }

    const questionIdMap = new Map()
    let importedQuestions = 0
    for (const q of sourceQuestions) {
      const insQ = await client.query(
        `INSERT INTO questions(
           exam_id, question_number, wording, question_type, answers_layout,
           score_correct, score_wrong, score_empty
         )
         VALUES($1,$2,$3,$4,$5,$6,$7,$8)
         RETURNING id`,
        [
          newExamId,
          Number.isFinite(Number(q.question_number)) ? Number(q.question_number) : importedQuestions + 1,
          q.wording || '',
          q.question_type === 'multiple' ? 'multiple' : 'single',
          q.answers_layout === 'horizontal' ? 'horizontal' : 'vertical',
          Number.isFinite(Number(q.score_correct)) ? Number(q.score_correct) : 1,
          Number.isFinite(Number(q.score_wrong)) ? Number(q.score_wrong) : 0,
          Number.isFinite(Number(q.score_empty)) ? Number(q.score_empty) : 0,
        ]
      )
      importedQuestions++
      if (Number.isFinite(Number(q.id))) questionIdMap.set(Number(q.id), insQ.rows[0].id)
    }

    let importedAnswers = 0
    for (const a of sourceAnswers) {
      const srcQuestionId = Number(a.question_id)
      const newQuestionId = questionIdMap.get(srcQuestionId)
      if (!newQuestionId) continue
      await client.query(
        `INSERT INTO answers(question_id, answer_letter, wording, is_correct)
         VALUES($1,$2,$3,$4)`,
        [
          newQuestionId,
          String(a.answer_letter || 'A').slice(0, 1).toUpperCase(),
          a.wording || '',
          a.is_correct === true,
        ]
      )
      importedAnswers++
    }

    let importedScans = 0
    for (const s of sourceScans) {
      const fallbackRel = path.join('scans', path.basename(String(s.filename || `scan_${Date.now()}.pdf`)))
      const rel = normalizeRelPath(s.relative_upload_path || fallbackRel)
      const uploadPath = safeJoin(newProjectDir, rel)
      if (!uploadPath) continue
      fs.mkdirSync(path.dirname(uploadPath), { recursive: true })
      await client.query(
        `INSERT INTO scans(
           exam_id, filename, upload_path, processed, uploaded_at,
           validation_status, validation_score, validation_issues, validation_details
         )
         VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
        [
          newExamId,
          s.filename || path.basename(rel),
          uploadPath,
          s.processed === true,
          s.uploaded_at || new Date(),
          s.validation_status || 'pending',
          Number.isFinite(Number(s.validation_score)) ? Number(s.validation_score) : null,
          normalizeJsonField(s.validation_issues, []),
          normalizeJsonField(s.validation_details, {}),
        ]
      )
      importedScans++
    }

    let importedResults = 0
    for (const r of sourceResults) {
      const oldStudentId = Number(r.student_id)
      const mappedStudentId = studentIdMap.get(oldStudentId) || studentIdByMatricule.get(r.matricule) || null
      await client.query(
        `INSERT INTO results(
           exam_id, student_id, matricule, copy_number, total_score, max_score, corrected_at
         )
         VALUES($1,$2,$3,$4,$5,$6,$7)`,
        [
          newExamId,
          mappedStudentId,
          r.matricule || null,
          Number.isFinite(Number(r.copy_number)) ? Number(r.copy_number) : null,
          Number.isFinite(Number(r.total_score)) ? Number(r.total_score) : null,
          Number.isFinite(Number(r.max_score)) ? Number(r.max_score) : null,
          r.corrected_at || new Date(),
        ]
      )
      importedResults++
    }

    let importedChunks = 0
    for (const c of sourceChunks) {
      if (!c || !c.content) continue
      const embedding = toVectorLiteral(c.embedding)
      if (embedding) {
        try {
          await client.query(
            `INSERT INTO course_chunks(exam_id, filename, chunk_index, content, embedding, created_at)
             VALUES($1,$2,$3,$4,$5::vector,$6)`,
            [
              newExamId,
              c.filename || 'imported',
              Number.isFinite(Number(c.chunk_index)) ? Number(c.chunk_index) : importedChunks,
              c.content,
              embedding,
              c.created_at || new Date(),
            ]
          )
          importedChunks++
          continue
        } catch (_) {
          // Fallback to NULL embedding when vector format/dimension is not accepted.
        }
      }
      await client.query(
        `INSERT INTO course_chunks(exam_id, filename, chunk_index, content, embedding, created_at)
         VALUES($1,$2,$3,$4,$5,$6)`,
        [
          newExamId,
          c.filename || 'imported',
          Number.isFinite(Number(c.chunk_index)) ? Number(c.chunk_index) : importedChunks,
          c.content,
          null,
          c.created_at || new Date(),
        ]
      )
      importedChunks++
    }

    await client.query('COMMIT')

    res.status(201).json({
      ok: true,
      exam_id: newExamId,
      title: sourceExam.title,
      has_project: hasProjectSource,
      counts: {
        students: importedStudents,
        questions: importedQuestions,
        answers: importedAnswers,
        scans: importedScans,
        results: importedResults,
        course_chunks: importedChunks,
      },
    })
  } catch (err) {
    if (client) {
      try { await client.query('ROLLBACK') } catch (_) {}
    }
    if (newProjectDir && fs.existsSync(newProjectDir)) {
      try { fs.rmSync(newProjectDir, { recursive: true, force: true }) } catch (_) {}
    }
    res.status(500).json({ error: err.message })
  } finally {
    if (client) client.release()
    if (archivePath && fs.existsSync(archivePath)) {
      try { fs.unlinkSync(archivePath) } catch (_) {}
    }
    if (extractDir && fs.existsSync(extractDir)) {
      try { fs.rmSync(extractDir, { recursive: true, force: true }) } catch (_) {}
    }
  }
})

module.exports = router
