/**
 * AMC Service
 * -----------
 * Wraps all AMC CLI commands called from the API.
 * Option names verified against the INSTALLED Debian Bookworm AMC binaries
 * (inspected via: grep "GetProjectOptions" -A 60 /usr/libexec/AMC/perl/AMC-*.pl)
 *
 *   AMC-prepare        → --mode, --with, --filter, --data, --prefix (NOT --builddir),
 *                         --out-sujet, --out-corrige, --latex-stdout, <source>
 *                         modes: f (filter), S (solution), C (catalog), s (subject), k (individual corrige), b (scoring)
 *                         NOTE: mode 'm' does NOT exist! meptex is a separate command.
 *   AMC-meptex         → --src <calage.xy>, --data <data_dir>
 *                         MUST be called after prepare to populate layout.sqlite (layout_page etc.)
 *   AMC-imprime        → --data, --sujet, --output, --methode, --split
 *   AMC-analyse        → --data, --cr, --tol-marque, --n-procs, <scan files>
 *   AMC-note           → --data, --seuil
 *   AMC-association-auto → --data, --liste, --liste-key, --notes-id
 *   AMC-annotate       → --data, --cr, --subject, --names-file, --filename-model, --sort
 *   AMC-export         → --module, --data, --fich-noms, --output, --sort, --useall
 */

const { execFile } = require('child_process')
const path  = require('path')
const fs    = require('fs')
const fsP   = require('fs').promises
const { pool } = require('../db')

const AMC_PROJECTS_DIR = process.env.AMC_PROJECTS_DIR || '/amc-projects'

// ─── Utility: run a shell command ─────────────────────────────────────────────
function run(cmd, args, cwd) {
  return new Promise((resolve, reject) => {
    console.log(`[AMC] ${cmd} ${args.join(' ')}`)
    execFile(cmd, args, { cwd, maxBuffer: 20 * 1024 * 1024 }, (err, stdout, stderr) => {
      if (err) {
        const e = new Error(`Command failed: ${cmd} ${args.join(' ')}\n${stderr || err.message}`)
        e.stdout = stdout
        e.stderr = stderr
        return reject(e)
      }
      resolve({ stdout, stderr })
    })
  })
}

// ─── Run an AMC subcommand ────────────────────────────────────────────────────
function amc(subcommand, args, cwd) {
  return run('auto-multiple-choice', [subcommand, ...args], cwd)
}

// ─── Project directory helpers ────────────────────────────────────────────────
function projectDir(examId) {
  return path.join(AMC_PROJECTS_DIR, `exam_${examId}`)
}

function ensureDirs(...dirs) {
  for (const d of dirs) {
    if (!fs.existsSync(d)) fs.mkdirSync(d, { recursive: true })
  }
}

// ─── Determine association code length from students ─────────────────────────
async function getMatriculeCodeLength(examId) {
  const r = await pool.query(
    'SELECT assoc_code, matricule FROM students WHERE exam_id=$1 LIMIT 5',
    [examId]
  )
  if (!r.rows.length) return 10
  // Use assoc_code (chosen key column); fall back to matricule
  const max = Math.max(...r.rows.map(s => (s.assoc_code || s.matricule || '').length))
  return max > 0 ? max : 10
}

// ─── Get the association key stored for an exam ───────────────────────────────
async function getAssocKey(examId) {
  const r = await pool.query('SELECT assoc_key FROM exams WHERE id=$1', [examId])
  return (r.rows[0]?.assoc_key || 'matricule').trim()
}

// ─── Generate AMC-TXT source from DB questions ────────────────────────────────
async function generateAmcTxt(examId) {
  const examResult = await pool.query(
    `SELECT e.*, s.name AS subject_name, t.full_name AS teacher_name
     FROM exams e
     LEFT JOIN subjects s ON s.id = e.subject_id
     LEFT JOIN teachers t ON t.id = e.teacher_id
     WHERE e.id = $1`,
    [examId]
  )
  if (!examResult.rows.length) throw Object.assign(new Error('Exam not found'), { status: 404 })
  const exam = examResult.rows[0]

  const students = await pool.query(
    'SELECT COUNT(*) AS cnt FROM students WHERE exam_id=$1',
    [examId]
  )
  const studentCount = parseInt(students.rows[0].cnt, 10) || 1
  const codeLen      = await getMatriculeCodeLength(examId)
  const assocKey     = await getAssocKey(examId)

  const questions = await pool.query(
    'SELECT * FROM questions WHERE exam_id=$1 ORDER BY question_number',
    [examId]
  )

  // AMC-TXT format: title line, then questions
  // The \AMCcode and \onecopy directives are injected via LaTeX options below.
  // We embed them as AMC-TXT "LaTeX" directives using the SpecialTitle block.
  let txt = `# ${exam.title}\n`
  txt += `# Matière: ${exam.subject_name || ''}\n`
  txt += `# Enseignant: ${exam.teacher_name || ''}\n`
  txt += `# Date: ${formatExamDateForHeader(exam.exam_date)}\n`
  txt += `# Durée: ${formatDurationForHeader(exam.duration_minutes)}\n`
  // Pass student count and code length as AMC-TXT options so the LaTeX
  // filter can use them for \onecopy and \AMCcode.
  txt += `# ncopies: ${studentCount}\n`
  txt += `# code: ${assocKey}:${codeLen}\n`
  txt += '\n'

  for (const q of questions.rows) {
    const answers = await pool.query(
      'SELECT * FROM answers WHERE question_id=$1 ORDER BY answer_letter',
      [q.id]
    )

    // ** = multiple choice, * = single choice
    if (q.question_type === 'multiple') {
      txt += `** ${q.wording}\n`
    } else {
      txt += `* ${q.wording}\n`
    }

    // Barème: b=correct, m=wrong, v=empty
    txt += `[bareme=b=${q.score_correct},m=${q.score_wrong},v=${q.score_empty}]\n`

    for (const a of answers.rows) {
      const prefix = a.is_correct ? '+' : '-'
      txt += `${prefix} ${a.wording}\n`
    }
    txt += '\n'
  }

  return { txt, studentCount, codeLen }
}

// ─── Get copy_mode for an exam ────────────────────────────────────────────────
async function getCopyMode(examId) {
  const r = await pool.query('SELECT copy_mode FROM exams WHERE id=$1', [examId])
  return (r.rows[0]?.copy_mode || 'named').trim()
}

function normalizeStudentsSortColumn(value) {
  const normalized = String(value || '').trim().toLowerCase()
  const allowed = new Set([
    'sort_order_index',
    'sort_value',
    'last_name',
    'first_name',
    'matricule',
    'assoc_code',
  ])
  return allowed.has(normalized) ? normalized : 'sort_order_index'
}

function normalizeStudentsSortDirection(value) {
  return String(value || '').trim().toLowerCase() === 'desc' ? 'desc' : 'asc'
}

async function getStudentsSortSettings(examId) {
  const r = await pool.query(
    'SELECT students_sort_column, students_sort_direction FROM exams WHERE id=$1',
    [examId]
  )
  return {
    column: normalizeStudentsSortColumn(r.rows[0]?.students_sort_column),
    direction: normalizeStudentsSortDirection(r.rows[0]?.students_sort_direction),
  }
}

function isNumericLike(value) {
  if (value === null || value === undefined) return false
  const s = String(value).trim()
  if (!s) return false
  return /^[-+]?\d+(?:[.,]\d+)?$/.test(s)
}

function compareStudentValues(a, b, direction) {
  const aEmpty = a === null || a === undefined || String(a).trim() === ''
  const bEmpty = b === null || b === undefined || String(b).trim() === ''
  if (aEmpty && bEmpty) return 0
  if (aEmpty) return 1
  if (bEmpty) return -1

  const dir = direction === 'desc' ? -1 : 1
  const av = String(a).trim()
  const bv = String(b).trim()

  if (isNumericLike(av) && isNumericLike(bv)) {
    const an = parseFloat(av.replace(',', '.'))
    const bn = parseFloat(bv.replace(',', '.'))
    if (an < bn) return -1 * dir
    if (an > bn) return 1 * dir
    return 0
  }

  return av.localeCompare(bv, 'fr', { numeric: true, sensitivity: 'base' }) * dir
}

function studentSortFieldValue(student, column) {
  switch (column) {
    case 'last_name':
      return student.last_name
    case 'first_name':
      return student.first_name
    case 'matricule':
      return student.matricule
    case 'assoc_code':
      return student.assoc_code
    case 'sort_value':
      return student.sort_value
    case 'sort_order_index':
    default:
      return student.sort_order_index
  }
}

function sortStudentsRows(rows, settings = {}) {
  const column = normalizeStudentsSortColumn(settings.column)
  const direction = normalizeStudentsSortDirection(settings.direction)
  return [...rows].sort((a, b) => {
    const primary = compareStudentValues(
      studentSortFieldValue(a, column),
      studentSortFieldValue(b, column),
      direction
    )
    if (primary !== 0) return primary

    const rank = compareStudentValues(a.sort_order_index, b.sort_order_index, 'asc')
    if (rank !== 0) return rank
    return compareStudentValues(a.id, b.id, 'asc')
  })
}

async function getOrderedStudents(examId) {
  const [studentsResult, settings] = await Promise.all([
    pool.query('SELECT * FROM students WHERE exam_id=$1 ORDER BY id', [examId]),
    getStudentsSortSettings(examId),
  ])
  return sortStudentsRows(studentsResult.rows, settings)
}

function formatNamedCandidateDisplay(student) {
  const nom = (student?.last_name || '').replace(/,/g, ' ').trim()
  const prenom = (student?.first_name || '').replace(/,/g, ' ').trim()
  const matricule = (student?.matricule || '').replace(/,/g, ' ').trim()
  const fullName = [nom, prenom].filter(Boolean).join(' ').trim()
  return `${fullName}${fullName ? ' - ' : ''}${matricule}`
}

// ─── Generate students CSV from DB ────────────────────────────────────────────
// Named mode:     columns = nom, prenom, nom_complet   (used for \AMCassociation + imprime)
// Anonymous mode: columns = nom, prenom, matricule   (used for \AMCcode grid + association-auto)
async function writeStudentsCsv(examId, listPath) {
  const students = await getOrderedStudents(examId)
  const copyMode = await getCopyMode(examId)
  let lines
  if (copyMode === 'named') {
    lines = [
      'nom,prenom,nom_complet',
      ...students.map(s => {
        const nom    = (s.last_name  || '').replace(/,/g, ' ')
        const prenom = (s.first_name || '').replace(/,/g, ' ')
        return `${nom},${prenom},${formatNamedCandidateDisplay(s)}`
      }),
    ]
  } else {
    const assocKey = await getAssocKey(examId)
    lines = [
      `nom,prenom,${assocKey}`,
      // Use assoc_code (value of the chosen key column); fall back to matricule
      ...students.map(s => `${s.last_name},${s.first_name},${s.assoc_code || s.matricule}`),
    ]
  }
  await fsP.writeFile(listPath, lines.join('\n'), 'utf-8')
  return students
}

// ─── PUBLIC API ───────────────────────────────────────────────────────────────

/**
 * 1. Initialise the project directory.
 *    Writes a LaTeX source directly (bypassing the plain text filter) so we
 *    can include \AMCcode{matricule}{N} — the student identification grid —
 *    and set \onecopy to the exact number of enrolled students.
 */
async function initProject(examId) {
  const dir      = projectDir(examId)
  const srcDir   = path.join(dir, 'src')
  const dataDir  = path.join(dir, 'data')
  const scansDir = path.join(dir, 'scans')
  const crDir    = path.join(dir, 'cr')
  const exportDir= path.join(dir, 'export')

  ensureDirs(dir, srcDir, dataDir, scansDir, crDir, exportDir)

  const { txt, studentCount, codeLen } = await generateAmcTxt(examId)

  // Write the AMC-TXT source (kept for reference)
  const txtPath = path.join(srcDir, 'exam.txt')
  await fsP.writeFile(txtPath, txt, 'utf-8')

  // Write the students CSV
  const listPath = path.join(dir, 'students.csv')
  await writeStudentsCsv(examId, listPath)

  // Build a direct LaTeX source with \AMCcode and the correct \onecopy count.
  // This replaces the plain-filter approach so student codes are embedded.
  const assocKey = await getAssocKey(examId)

  const examResult = await pool.query(
    `SELECT
       e.title, e.copy_mode, e.language, e.exam_date, e.duration_minutes,
       e.show_controllers_box,
       e.page_margin_top_mm, e.page_margin_bottom_mm, e.page_margin_left_mm, e.page_margin_right_mm,
       e.question_columns, e.show_question_column_separator, e.show_question_separator,
       e.shuffle_questions_and_choices,
       s.name AS subject_name, t.full_name AS teacher_name
     FROM exams e
     LEFT JOIN subjects s ON s.id = e.subject_id
     LEFT JOIN teachers t ON t.id = e.teacher_id
     WHERE e.id = $1`, [examId]
  )
  const exam = examResult.rows[0]
  const copyMode  = (exam.copy_mode || 'named').trim()
  const examLang  = (exam.language  || 'fr').trim()
  const isArabic  = examLang === 'ar'
  const showControllersBox = parseBoolean(exam.show_controllers_box, true)
  const marginTopMm = clampInt(exam.page_margin_top_mm, 25, 80, 25)
  const marginBottomMm = clampInt(exam.page_margin_bottom_mm, 25, 80, 25)
  const marginLeftMm = clampInt(exam.page_margin_left_mm, 15, 40, 15)
  const marginRightMm = clampInt(exam.page_margin_right_mm, 15, 40, 15)
  const questionColumns = clampInt(exam.question_columns, 1, 3, 1)
  const showQuestionColumnSeparator = parseBoolean(exam.show_question_column_separator, false)
  const showQuestionSeparator = parseBoolean(exam.show_question_separator, false)
  const shuffleQuestionsAndChoices = parseBoolean(exam.shuffle_questions_and_choices, true)
  const amcPackageOptions = shuffleQuestionsAndChoices
    ? 'bloc'
    : 'bloc,noshuffle,noshufflegroups'
  const columnSeparatorRule = (showQuestionColumnSeparator && questionColumns > 1) ? '0.25pt' : '0pt'
  const horizontalChoicesVerticalPadding = '1ex'
  const horizontalChoicesLineSpread = '1.12'
  const horizontalChoicesArrayStretch = '1.18'
  const questionSeparatorBlock = showQuestionSeparator
    ? '  \\vspace{0.4ex}\\noindent\\rule{\\linewidth}{0.25pt}\\vspace{0.4ex}\n'
    : '  \\vspace{0.6ex}\n'

  const questions = await pool.query(
    'SELECT * FROM questions WHERE exam_id=$1 ORDER BY question_number', [examId]
  )

  let elements = ''
  const questionsGroupId = 'grpQuestions'
  for (const q of questions.rows) {
    const answers = await pool.query(
      'SELECT * FROM answers WHERE question_id=$1 ORDER BY answer_letter', [q.id]
    )
    const qId   = `Q${String(q.id).padStart(3, '0')}`
    const qType = q.question_type === 'multiple' ? 'questionmult' : 'question'
    const choicesEnv = q.answers_layout === 'horizontal' ? 'choiceshoriz' : 'choices'
    const choices = answers.rows.map(a =>
      `      \\${a.is_correct ? 'correct' : 'wrong'}choice{${escapeTex(a.wording)}}`
    ).join('\n')
    const choicesBlock = choicesEnv === 'choiceshoriz'
      ? `    {\\renewcommand{\\arraystretch}{${horizontalChoicesArrayStretch}}\\linespread{${horizontalChoicesLineSpread}}\\selectfont
    \\vspace{${horizontalChoicesVerticalPadding}}
    \\begin{${choicesEnv}}
${choices}
    \\end{${choicesEnv}}
    \\vspace{${horizontalChoicesVerticalPadding}}}`
      : `    \\begin{${choicesEnv}}
${choices}
    \\end{${choicesEnv}}`

    elements += `\\element{${questionsGroupId}}{
  \\begin{${qType}}{${qId}}
    ${escapeTex(q.wording)}
    \\bareme{b=${q.score_correct},m=${q.score_wrong},v=${q.score_empty}}
${choicesBlock}
  \\end{${qType}}
${questionSeparatorBlock}}
`
  }
  // Insert question group once; when enabled, AMC shuffles question order per copy.
  const insertions = (questions.rows.length === 0)
    ? ''
    : (shuffleQuestionsAndChoices
      ? `  \\shufflegroup{${questionsGroupId}}\n  \\insertgroup{${questionsGroupId}}\n`
      : `  \\insertgroup{${questionsGroupId}}\n`)

  // Build header minipage depending on copy mode:
  //   named:     show a text box "NOM & Prénom:" with \AMCassociation{nom_complet}
  //              No digit grid (\AMCcode) is needed — imprime pre-assigns each copy.
  //   anonymous: show \AMCcode{matricule}{N} digit grid the student fills in.
  const identSignatureHint = isArabic
    ? '\\RL{توقيع المترشح}'
    : 'Signature du candidat'
  const identSignatureBoxWidth = '4.5cm'
  const identSignatureBoxHeight = '0.8cm'
  const identSignatureTextAndBox = isArabic
    ? '\\fbox{\\parbox[t][' + identSignatureBoxHeight + '][t]{' + identSignatureBoxWidth + '}{\\raggedleft\\footnotesize\\itshape ' + identSignatureHint + '\\\\[0.35cm]\\strut}}'
    : '\\fbox{\\parbox[t][' + identSignatureBoxHeight + '][t]{' + identSignatureBoxWidth + '}{\\raggedright\\footnotesize\\itshape ' + identSignatureHint + '\\\\[0.35cm]\\strut}}'
  const stampLabel = isArabic ? '\\RL{الختم}' : 'Cachet'
  const stampMargin = '1cm'
  const identStampCircle = '\\begin{tikzpicture}[baseline=(c.base)]\\node[draw,circle,minimum size=2cm,inner sep=0pt] (c) {\\scriptsize ' + stampLabel + '};\\end{tikzpicture}'
  const identStampCircleAr = identStampCircle + '\\hspace*{' + stampMargin + '}'
  const identStampCircleFr = identStampCircle + '\\hspace*{' + stampMargin + '}'
  const identSignatureLine = isArabic
    ? '\\begin{tabular*}{\\linewidth}{@{}r@{\\extracolsep{\\fill}}l@{}}'
      + identSignatureTextAndBox + ' & ' + identStampCircleAr
      + '\\end{tabular*}'
    : '\\begin{tabular*}{\\linewidth}{@{}l@{\\extracolsep{\\fill}}r@{}}'
      + identSignatureTextAndBox + ' & ' + identStampCircleFr
      + '\\end{tabular*}'
  let identBlock
  if (copyMode === 'named') {
    identBlock = ''
      + '  \\begin{minipage}{.50\\linewidth}\n'
      + '    \\textbf{Nom \\& Pr' + String.fromCharCode(92) + "'{e}nom / Num examen~:}\\\\[2mm]\n"
      + '    \\framebox[\\linewidth]{\\rule{0pt}{8mm}\\AMCassociation{nom_complet}}\\\\[1mm]\n'
      + '    ' + identSignatureLine + '\n'
      + '  \\end{minipage}\n'
  } else {
    identBlock = ''
      + '  \\begin{minipage}{.50\\linewidth}\n'
      + '    \\textbf{Num examen:} \\AMCassociation{' + assocKey + '}\\\\[1mm]\n'
      + '    \\AMCcode{' + assocKey + '}{' + codeLen + '}\n'
      + '  \\end{minipage}\n'
  }

  // In named mode, \AMCstudentslistfile tells meptex where the students list is
  // and which key to use — this is how layout_association gets populated for AMC-imprime.
  const studentsListDirective = (copyMode === 'named')
    ? '\\AMCstudentslistfile{' + listPath.replace(/\\/g, '/') + '}{nom_complet}\n'
    : ''

  // ── Arabic-specific preamble additions ──────────────────────────────────
  // Key constraints for AMC + Arabic:
  //  1. numerals=maghrib → Western digits (0-9), prevents polyglossia from
  //     substituting 1→٢ which breaks AMC's \ifnum / \AMCcode internals.
  //  2. \arabicfonttt must be defined — polyglossia requires it when Arabic
  //     is the main language and any \texttt occurs (AMC digit-grid).
  //  3. xltxtra must NOT be loaded alongside polyglossia/bidi — both define
  //     \XeTeX/\XeLaTeX causing a fatal conflict. Polyglossia already pulls
  //     in fontspec so xltxtra is redundant for Arabic documents.
  //  4. \setmonofont → DejaVu Sans Mono so AMC's digit-label columns always
  //     resolve to a font that has 0-9.
  const arabicPreamble = isArabic
    ? '\\usepackage{polyglossia}\n'
      + '\\setmainlanguage[numerals=maghrib]{arabic}\n'
      + '\\setotherlanguage{french}\n'
      + '\\setmainfont[Script=Arabic]{Amiri}\n'
      + '\\newfontfamily\\arabicfonttt[Script=Arabic]{Amiri}\n'
      + '\\setmonofont{DejaVu Sans Mono}\n'
      + '\\def\\AMCbeginQuestion#1#2{\\par\\noindent{\\RL{السؤال~\\LR{#1}}~#2:}}\n'
      + '\\def\\AMCformQuestion#1{\\vspace{\\AMCformVSpace}\\par{\\large \\RL{السؤال~\\LR{#1}}:}}\n'
    : '\\setmainfont{Linux Libertine O}\n'

  // xltxtra loads metalogo which defines \XeTeX; bidi (pulled by polyglossia
  // for Arabic) also defines \XeTeX → conflict. Skip xltxtra for Arabic.
  const xltxtraLine = isArabic ? '' : '\\usepackage{xltxtra}\n'
  const geometryOptionsLine = '\\PassOptionsToPackage{a4paper,top=' + marginTopMm + 'mm,bottom=' + marginBottomMm + 'mm,left=' + marginLeftMm + 'mm,right=' + marginRightMm + 'mm}{geometry}\n'
  const geometryApplyLine = '\\geometry{top=' + marginTopMm + 'mm,bottom=' + marginBottomMm + 'mm,left=' + marginLeftMm + 'mm,right=' + marginRightMm + 'mm}\n'
  const layoutPreamble = ''
    + '\\setlength{\\parindent}{0pt}\n'
    + '\\setlength{\\parskip}{0pt}\n'
    + '\\setlength{\\columnsep}{4mm}\n'
    + '\\setlength{\\columnseprule}{' + columnSeparatorRule + '}\n'

  // ── Label strings ─────────────────────────────────────────────────────────
  const lblSubject   = isArabic ? '\u0627\u0644\u0645\u0627\u062f\u0629' : 'Mati\u00e8re'
  const lblDate      = isArabic ? '\u0627\u0644\u062a\u0627\u0631\u064a\u062e' : 'Date'
  const lblDuration  = isArabic ? '\u0627\u0644\u0645\u062f\u0629' : 'Dur\u00e9e'
  const lblQuestionCount = isArabic ? 'عدد الأسئلة' : 'Nombre de questions'
  const lblCandidate = isArabic
    ? '\u0627\u0633\u0645 \u0627\u0644\u0645\u062a\u0631\u0634\u062d'
    : 'Nom du candidat'
  const lblControllers = isArabic
    ? '\u0623\u0633\u0645\u0627\u0621 \u0645\u0631\u0627\u0642\u0628\u064a \u0627\u0644\u0627\u0645\u062a\u062d\u0627\u0646'
    : 'Noms des surveillants de l\'examen'
  const examNoticeFillText = isArabic
    ? 'التعليمات : يجب تعبئة خانات الإجابات الصحيحة بالكامل باستخدام قلم بحبر أسود'
    : 'Consignes : Les cases correspondant aux réponses correctes doivent être entièrement remplies à l’aide d’un stylo à encre noire.'
  const examNoticeFillTextEscaped = escapeTex(examNoticeFillText)
  const examNoticeTopSpacing = '2mm'
  const postNoticeSectionSpacing = isArabic ? '0.8mm' : '2mm'
  const headerDividerTopSpacing = isArabic ? '1mm' : '2mm'
  const examDateLabel = escapeTex(formatExamDateForHeader(exam.exam_date))
  const examDurationLabel = escapeTex(formatDurationForHeader(exam.duration_minutes, isArabic))
  const examQuestionCountLabel = String(questions.rows.length)


  // ── Header minipage (title + subject + date/duration) ─────────────────────
  const headerMinipage = isArabic
    ? '  \\begin{minipage}{.45\\linewidth}\n'
      + '    \\begin{flushright}\n'
      + '    {\\Large\\bf \\RL{' + escapeTex(exam.title) + '}}\\\\[2mm]\n'
      + '    \\RL{' + lblSubject + '~: ' + escapeTex(exam.subject_name || '') + '}\\\\\n'
      + '    \\RL{' + lblDate + '~: ' + examDateLabel + ' \\textbar{} ' + lblDuration + '~: ' + examDurationLabel + '}\\\\[0.5mm]\n'
      + '    \\RL{' + lblQuestionCount + '~: ' + examQuestionCountLabel + '}\\\\[0.5mm]\n'
      + '    {\\small\\bfseries\\RL{' + examNoticeFillTextEscaped + '}}\\par\n'
      + '    \\end{flushright}\n'
      + '  \\end{minipage}\\hfill\n'
    : '  \\begin{minipage}{.45\\linewidth}\n'
      + '    {\\Large\\bf ' + escapeTex(exam.title) + '}\\\\[2mm]\n'
      + '    Mati' + String.fromCharCode(92) + String.fromCharCode(96) + '{e}re~: ' + escapeTex(exam.subject_name || '') + '\\\\\n'
      + '    Date~: ' + examDateLabel + ' \\textbar{} Dur\u00e9e~: ' + examDurationLabel + '\\\\\n'
      + '    ' + lblQuestionCount + '~: ' + examQuestionCountLabel + '\n'
      + '  \\end{minipage}\\hfill\n'

  // Named-mode ident block label for Arabic
  if (isArabic && copyMode === 'named') {
    identBlock = identBlock
      .replace(
        '\\textbf{Nom \\& Pr' + String.fromCharCode(92) + "'{e}nom / Num examen~:}",
        '\\textbf{\\RL{\u0627\u0644\u0627\u0633\u0645 \u0648 \u0627\u0644\u0644\u0642\u0628 / \u0631\u0642\u0645 \u0627\u0644\u0627\u0645\u062a\u062d\u0627\u0646~:}}'
      )
  }

  const examNoticeBlock = isArabic
    ? ''
    : '  \\vspace{' + examNoticeTopSpacing + '}{\\small\\bfseries ' + escapeTex(examNoticeFillText) + '}\\par\n'

  const controllersBoxBlock = (copyMode === 'anonymous')
    ? (showControllersBox
      ? (isArabic
        ? '  \\vspace{' + postNoticeSectionSpacing + '}\\begin{minipage}[t]{.49\\linewidth}\n'
          + '    \\begin{flushright}\\textbf{\\RL{' + escapeTex(lblCandidate) + '}}\\end{flushright}\n'
          + '    \\fbox{\\parbox[t][12mm][t]{\\dimexpr\\linewidth-2\\fboxsep-2\\fboxrule\\relax}{\\strut}}\\par\n'
          + '  \\end{minipage}\\hfill\n'
          + '  \\begin{minipage}[t]{.49\\linewidth}\n'
          + '    \\begin{flushright}\\textbf{\\RL{' + escapeTex(lblControllers) + '}}\\end{flushright}\n'
          + '    \\fbox{\\parbox[t][12mm][t]{\\dimexpr\\linewidth-2\\fboxsep-2\\fboxrule\\relax}{\\strut}}\\par\n'
          + '  \\end{minipage}\n'
        : '  \\vspace{2mm}\\begin{minipage}[t]{.49\\linewidth}\n'
          + '    \\textbf{' + escapeTex(lblCandidate) + '}\\\\[1mm]\n'
          + '    \\fbox{\\parbox[t][12mm][t]{\\dimexpr\\linewidth-2\\fboxsep-2\\fboxrule\\relax}{\\strut}}\\par\n'
          + '  \\end{minipage}\\hfill\n'
          + '  \\begin{minipage}[t]{.49\\linewidth}\n'
          + '    \\textbf{' + escapeTex(lblControllers) + '}\\\\[1mm]\n'
          + '    \\fbox{\\parbox[t][12mm][t]{\\dimexpr\\linewidth-2\\fboxsep-2\\fboxrule\\relax}{\\strut}}\\par\n'
          + '  \\end{minipage}\n')
      : (isArabic
        ? '  \\vspace{' + postNoticeSectionSpacing + '}\\begin{flushright}\\textbf{\\RL{' + escapeTex(lblCandidate) + '}}\\end{flushright}\n'
          + '  \\fbox{\\parbox[t][12mm][t]{\\dimexpr\\linewidth-2\\fboxsep-2\\fboxrule\\relax}{\\strut}}\\par\n'
        : '  \\vspace{2mm}\\noindent\\textbf{' + escapeTex(lblCandidate) + '}\\\\[1mm]\n'
          + '  \\fbox{\\parbox[t][12mm][t]{\\dimexpr\\linewidth-2\\fboxsep-2\\fboxrule\\relax}{\\strut}}\\par\n'))
    : (!showControllersBox
      ? ''
      : (isArabic
        ? '  \\vspace{' + postNoticeSectionSpacing + '}\\begin{flushright}\\textbf{\\RL{' + escapeTex(lblControllers) + '}}\\end{flushright}\n'
          + '  \\fbox{\\parbox[t][16mm][t]{\\dimexpr\\linewidth-2\\fboxsep-2\\fboxrule\\relax}{\\strut}}\\par\n'
        : '  \\vspace{2mm}\\noindent\\textbf{' + escapeTex(lblControllers) + '}\\\\[1mm]\n'
          + '  \\fbox{\\parbox[t][16mm][t]{\\dimexpr\\linewidth-2\\fboxsep-2\\fboxrule\\relax}{\\strut}}\\par\n'))

  const questionsBlock = questionColumns > 1
    ? '  \\begin{multicols}{' + questionColumns + '}\n' + insertions + '  \\end{multicols}\n'
    : insertions

  // Build the LaTeX source using string concatenation (not template literals)
  // to avoid backtick conflicts with LaTeX accent commands like \`{e}
  const latex = '\\documentclass[a4paper]{article}\n'
    + xltxtraLine
    + geometryOptionsLine
    + '\\usepackage[' + amcPackageOptions + ']{automultiplechoice}\n'
    + '\\usepackage{multicol}\n'
    + '\\usepackage{tikz}\n'
    + geometryApplyLine
    + layoutPreamble
    + arabicPreamble
    + '\\begin{document}\n'
    + '\\AMCrandomseed{' + examId + '000}\n\n'
    + elements
    + '\\onecopy{' + studentCount + '}{\n\n'
    + studentsListDirective
    + '  %%% Header\n'
    + headerMinipage
    + identBlock + '\n'
    + examNoticeBlock
    + controllersBoxBlock
    + '  \\vspace{' + headerDividerTopSpacing + '}\\noindent\\hrule\\vspace{2mm}\n\n'
    + '  %%% Questions\n'
    + questionsBlock
    + '}\n'
    + '\\end{document}\n'

  const texPath = path.join(srcDir, 'exam.tex')
  await fsP.writeFile(texPath, latex, 'utf-8')

  await pool.query(
    'UPDATE exams SET amc_project_dir=$1, status=$2 WHERE id=$3',
    [dir, 'initialized', examId]
  )

  return { ok: true, dir, txtPath, texPath, studentCount, codeLen, source_preview: txt.slice(0, 600) }
}

// Escape special LaTeX characters in plain text
function escapeTex(str) {
  if (!str) return ''
  return str
    .replace(/\\/g, '\\textbackslash{}')
    .replace(/[&%$#_{}~^]/g, c => '\\' + c)
}

function formatExamDateForHeader(value) {
  if (!value) return '-'
  if (value instanceof Date) {
    const d = String(value.getDate()).padStart(2, '0')
    const m = String(value.getMonth() + 1).padStart(2, '0')
    const y = value.getFullYear()
    return `${d}/${m}/${y}`
  }
  const raw = String(value).trim()
  const iso = raw.includes('T') ? raw.slice(0, 10) : raw
  if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) {
    const [y, m, d] = iso.split('-')
    return `${d}/${m}/${y}`
  }
  return raw
}

function formatDurationForHeader(value, isArabic = false) {
  const n = Number(value)
  if (!Number.isFinite(n) || n <= 0) return '-'
  const minutes = Math.round(n)
  return isArabic ? `${minutes} \u062f\u0642\u064a\u0642\u0629` : `${minutes} min`
}

function clampInt(value, min, max, fallback) {
  const n = Number(value)
  if (!Number.isFinite(n)) return fallback
  const i = Math.round(n)
  if (i < min) return min
  if (i > max) return max
  return i
}

function clampFloat(value, min, max) {
  const n = Number(value)
  if (!Number.isFinite(n)) return min
  if (n < min) return min
  if (n > max) return max
  return n
}

function parseBoolean(value, fallback = true) {
  if (value === true || value === 1 || value === '1' || value === 'true' || value === 't') return true
  if (value === false || value === 0 || value === '0' || value === 'false' || value === 'f') return false
  return fallback
}

/**
 * 2. Prepare: compile the LaTeX source → PDF
 *    Uses the .tex file (not the plain filter) so \AMCcode is included.
 */
async function prepareProject(examId) {
  const dir     = projectDir(examId)
  const srcDir  = path.join(dir, 'src')
  const texPath = path.join(srcDir, 'exam.tex')
  const dataDir = path.join(dir, 'data')

  // Always regenerate source from current exam settings before prepare.
  // This keeps LaTeX output in sync with UI options (margins, controllers box...).
  await initProject(examId)
  ensureDirs(dataDir)

  // Clear ALL stale SQLite DBs on each prepare so there are no stale/conflicting data
  if (fs.existsSync(dataDir)) {
    const dbFiles = fs.readdirSync(dataDir).filter(f => f.endsWith('.sqlite') || f.endsWith('.db'))
    for (const f of dbFiles) fs.rmSync(path.join(dataDir, f), { force: true })
  }

  // ── STEP 1: mode 's' → compile LaTeX, generate exam.pdf + calage.xy
  //   (mode 's' = subject only; we do NOT include 'b' here because scoring_title
  //    must be written AFTER meptex so that code_digit_pattern = squarebrackets
  //    is available from layout.sqlite — otherwise scoring_title gets dot-format
  //    titles like "matricule.N" instead of "matricule[N]", breaking note.)
  const result = await amc('prepare', [
    '--mode',        's',
    '--with',        'xelatex',
    '--data',        dataDir,
    '--prefix',      dir + '/',
    '--out-sujet',   path.join(dir, 'exam.pdf'),
    '--out-corrige', path.join(dir, 'corrige.pdf'),
    '--latex-stdout',
    texPath,
  ], dir)

  // ── STEP 2: meptex → reads calage.xy and populates layout.sqlite
  //   (layout_page, layout_box, layout_digit, layout_question …)
  //   MUST run before mode 'b' so that code_digit_pattern is set correctly.
  const calageXy = path.join(dir, 'calage.xy')
  if (!fs.existsSync(calageXy)) {
    throw new Error(`calage.xy introuvable dans ${dir} — la compilation LaTeX a échoué`)
  }
  await amc('meptex', [
    '--src',  calageXy,
    '--data', dataDir,
  ], dir)

  // ── STEP 3: mode 'b' → reads layout.sqlite (now with squarebrackets pattern)
  //   and writes scoring.sqlite with titles like "matricule[N]"
  //   so that AMC-note can detect the \AMCcode grid digits and populate scoring_code.
  await amc('prepare', [
    '--mode',        'b',
    '--with',        'xelatex',
    '--data',        dataDir,
    '--prefix',      dir + '/',
    '--latex-stdout',
    texPath,
  ], dir)

  await pool.query('UPDATE exams SET status=$1 WHERE id=$2', ['compiled', examId])
  return { ok: true, ...result }
}

/**
 * 3. Print: generate one PDF per student using AMC-imprime with the student list,
 *    then merge all individual PDFs into a single printable file using qpdf.
 *    Named mode:  AMC-imprime extracts one copy per student; then we stamp the
 *                 student's name in the header area using ghostscript.
 *    Anonymous:   returns exam.pdf directly (student fills the \AMCcode grid).
 */
async function generateCopies(examId, opts = {}) {
  const dir        = projectDir(examId)
  const dataDir    = path.join(dir, 'data')
  const copiesDir  = path.join(dir, 'copies')
  const subjectPdf = path.join(dir, 'exam.pdf')
  const listPath   = path.join(dir, 'students.csv')
  const mergedPdf  = path.join(dir, 'copies_merged.pdf')

  ensureDirs(copiesDir)

  if (!fs.existsSync(subjectPdf)) {
    throw new Error('exam.pdf not found – run prepare first')
  }

  // Persist the chosen mode into the DB
  const mode = opts.copy_mode === 'anonymous' ? 'anonymous' : 'named'
  await pool.query('UPDATE exams SET copy_mode=$1 WHERE id=$2', [mode, examId])

  // ── Mode anonyme : on retourne directement exam.pdf ──────────────────────
  if (mode === 'anonymous') {
    await pool.query('UPDATE exams SET status=$1 WHERE id=$2', ['printed', examId])
    return { ok: true, pdf: subjectPdf, mode: 'anonymous', note: 'Copies anonymes' }
  }

  // ── Mode nominatif : une copie par étudiant ───────────────────────────────
  const students = await writeStudentsCsv(examId, listPath)
  if (!students.length) {
    throw new Error('Aucun étudiant trouvé pour cet examen. Importez la liste CSV d\'abord.')
  }

  // Step 1: Use AMC-imprime to extract one PDF per student copy.
  // AMC-imprime reads layout_association (populated by meptex from \AMCstudentslistfile)
  // and extracts the correct pages for each student.
  // The %e pattern in the output filename is replaced by the student's nom_complet value.
  await amc('imprime', [
    '--data',           dataDir,
    '--sujet',          subjectPdf,
    '--methode',        'file',
    '--output',         path.join(copiesDir, 'copy-%e.pdf'),
    '--students-list',  listPath,
    '--list-key',       'nom_complet',
    '--progression-id', 'imprime',
  ], dir)

  // Step 2: Collect the per-student PDFs generated by imprime.
  // Try matching by nom_complet first; fallback to listing all copy-*.pdf files.
  let perStudentFiles = students
    .map(s => {
      const displayName = formatNamedCandidateDisplay(s)
      return { name: displayName, path: path.join(copiesDir, `copy-${displayName}.pdf`) }
    })
    .filter(f => fs.existsSync(f.path))

  if (!perStudentFiles.length) {
    // Fallback: imprime wrote copy-0001.pdf, copy-0002.pdf … (no %e substitution)
    // Map copy index → student by order
    const allCopies = fs.readdirSync(copiesDir)
      .filter(f => /^copy-\d{4}\.pdf$/.test(f))
      .sort()
    perStudentFiles = allCopies.map((f, i) => ({
      name: students[i] ? formatNamedCandidateDisplay(students[i]) : `Copy ${i + 1}`,
      path: path.join(copiesDir, f),
    }))
  }

  if (!perStudentFiles.length) {
    await pool.query('UPDATE exams SET status=$1 WHERE id=$2', ['printed', examId])
    return { ok: true, pdf: subjectPdf, mode: 'named', note: 'Imprime n\'a pas généré de copies individuelles' }
  }

  // Step 3: Keep cover page behavior intact:
  // - If page 1 already has the native name, do not touch it.
  // - If fallback is needed, stamp page 1 at the initial (header) position.
  // Then reproduce the same info in footer on pages 2..N.
  const stampedFiles = []
  let headerStampLayout = null
  let footerStampLayout = null
  for (const { name, path: copyPdf } of perStudentFiles) {
    const pageCount = await getPdfPageCount(copyPdf)
    const trailingPages = pageCount > 1
      ? Array.from({ length: pageCount - 1 }, (_, i) => i + 2)
      : []
    const hasNativeName = await pdfContainsName(copyPdf, name)

    if (hasNativeName && trailingPages.length === 0) {
      stampedFiles.push(copyPdf)
      continue
    }

    if (hasNativeName) {
      if (!footerStampLayout) footerStampLayout = await getNameStampLayout(examId, 'footer')
      const stampedPdf = copyPdf.replace(/\.pdf$/i, '_stamped.pdf')
      await stampNameOnPdf(copyPdf, stampedPdf, name, footerStampLayout, trailingPages)
      stampedFiles.push(stampedPdf)
      continue
    }

    if (!headerStampLayout) headerStampLayout = await getNameStampLayout(examId, 'header')
    const stampedFirstPdf = copyPdf.replace(/\.pdf$/i, '_stamped_p1.pdf')
    await stampNameOnPdf(copyPdf, stampedFirstPdf, name, headerStampLayout, [1])

    if (!trailingPages.length) {
      stampedFiles.push(stampedFirstPdf)
      continue
    }

    if (!footerStampLayout) footerStampLayout = await getNameStampLayout(examId, 'footer')
    const stampedPdf = copyPdf.replace(/\.pdf$/i, '_stamped.pdf')
    await stampNameOnPdf(stampedFirstPdf, stampedPdf, name, footerStampLayout, trailingPages)
    stampedFiles.push(stampedPdf)
  }

  // Step 4: Merge all stamped copies into one printable document.
  await run('qpdf', ['--empty', '--pages', ...stampedFiles, '--', mergedPdf], dir)

  // Step 5: Pre-fill association.sqlite so AMC knows which copy belongs to which student.
  await writeNamedAssociations(examId, perStudentFiles)

  await pool.query('UPDATE exams SET status=$1 WHERE id=$2', ['printed', examId])
  return { ok: true, pdf: mergedPdf, mode: 'named', count: stampedFiles.length }
}

// ─── Association helpers ───────────────────────────────────────────────────────

/**
 * Count non-null auto-associations in association.sqlite via Python.
 * Returns 0 if the DB doesn't exist or on any error.
 */
async function countNamedAssociations(assocDb) {
  if (!fs.existsSync(assocDb)) return 0
  const tmpScript = path.join('/tmp', `amc_count_${Date.now()}.py`)
  const script = `import sqlite3, sys
con = sqlite3.connect(sys.argv[1])
try:
    r = con.execute("SELECT COUNT(*) FROM association_association WHERE auto IS NOT NULL AND auto != ''").fetchone()
    print(r[0])
except Exception:
    print(0)
`
  fs.writeFileSync(tmpScript, script, 'utf-8')
  try {
    const { stdout } = await run('python3', [tmpScript, assocDb])
    return parseInt(stdout.trim(), 10) || 0
  } catch (_) {
    return 0
  } finally {
    try { fs.unlinkSync(tmpScript) } catch (_) {}
  }
}

/**
 * Write associations into association.sqlite.
 * rows = [{copyNum: Number, name: String}, ...]
 *
 * AMC schema:
 *   association_association(student, copy, manual, auto)
 *   - student = copy number read from barcode on scanned sheet (matches capture_page.student)
 *   - copy    = sub-copy number — always 0 when AMC-imprime uses single copies (matches capture_page.copy=0)
 *   - auto    = student identifier value (nom_complet)
 */
async function writeAssociationRows(assocDb, rows) {
  const tmpScript = path.join('/tmp', `amc_assoc_${Date.now()}.py`)
  const tmpData   = path.join('/tmp', `amc_assoc_${Date.now()}.json`)

  const script = `import sqlite3, sys, json
con = sqlite3.connect(sys.argv[1])
con.execute("CREATE TABLE IF NOT EXISTS association_association (student INTEGER, copy INTEGER, manual TEXT, auto TEXT, PRIMARY KEY(student,copy))")
con.execute("CREATE TABLE IF NOT EXISTS association_variables (name TEXT PRIMARY KEY, value TEXT)")
con.execute("DELETE FROM association_association")
with open(sys.argv[2]) as f:
    rows = json.load(f)
for r in rows:
    # copy=0: AMC uses copy=0 in capture_page when each student has exactly one copy
    con.execute("INSERT OR REPLACE INTO association_association (student,copy,manual,auto) VALUES (?,?,?,?)",
        (r["copyNum"], 0, None, r["name"]))
con.execute("INSERT OR REPLACE INTO association_variables (name,value) VALUES ('key_in_list','nom_complet')")
con.execute("INSERT OR REPLACE INTO association_variables (name,value) VALUES ('code','nom_complet')")
con.commit()
print("OK:", len(rows))
`
  fs.writeFileSync(tmpScript, script, 'utf-8')
  fs.writeFileSync(tmpData,   JSON.stringify(rows), 'utf-8')

  try {
    const { stdout } = await run('python3', [tmpScript, assocDb, tmpData])
    console.log('[AMC] writeAssociationRows:', stdout.trim())
  } finally {
    try { fs.unlinkSync(tmpScript) } catch (_) {}
    try { fs.unlinkSync(tmpData)   } catch (_) {}
  }
}

/**
 * Pre-fill association.sqlite for named mode after AMC-imprime.
 */
async function writeNamedAssociations(examId, perStudentFiles) {
  const dataDir = path.join(projectDir(examId), 'data')
  const assocDb = path.join(dataDir, 'association.sqlite')

  if (!fs.existsSync(assocDb)) {
    console.warn('[AMC] association.sqlite not found — skipping pre-fill')
    return
  }

  const rows = perStudentFiles.map((f, i) => ({ copyNum: i + 1, name: f.name }))
  await writeAssociationRows(assocDb, rows)
  console.log('[AMC] writeNamedAssociations: wrote', rows.length, 'associations')
}

/**
 * In named mode, remove stale association rows whose "auto" value no longer
 * exists in the current students list. Keeps copy numbers unchanged.
 */
async function pruneNamedAssociations(assocDb, validNames) {
  const tmpScript = path.join('/tmp', `amc_assoc_prune_${Date.now()}.py`)
  const tmpData   = path.join('/tmp', `amc_assoc_prune_${Date.now()}.json`)

  const script = `import sqlite3, sys, json
con = sqlite3.connect(sys.argv[1])
con.execute("CREATE TABLE IF NOT EXISTS association_association (student INTEGER, copy INTEGER, manual TEXT, auto TEXT, PRIMARY KEY(student,copy))")
with open(sys.argv[2]) as f:
    names = json.load(f)
before = con.execute("SELECT COUNT(*) FROM association_association").fetchone()[0]
if names:
    marks = ",".join(["?"] * len(names))
    con.execute("DELETE FROM association_association WHERE auto IS NOT NULL AND auto != '' AND auto NOT IN (" + marks + ")", tuple(names))
else:
    con.execute("DELETE FROM association_association WHERE auto IS NOT NULL AND auto != ''")
after = con.execute("SELECT COUNT(*) FROM association_association").fetchone()[0]
con.commit()
print("OK:", before - after)
`
  fs.writeFileSync(tmpScript, script, 'utf-8')
  fs.writeFileSync(tmpData, JSON.stringify(validNames || []), 'utf-8')

  try {
    const { stdout } = await run('python3', [tmpScript, assocDb, tmpData])
    const m = String(stdout || '').match(/OK:\s*(-?\d+)/)
    return m ? Math.max(0, parseInt(m[1], 10) || 0) : 0
  } finally {
    try { fs.unlinkSync(tmpScript) } catch (_) {}
    try { fs.unlinkSync(tmpData)   } catch (_) {}
  }
}

function normalizeForSearch(text) {
  return String(text || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase()
}

async function getPdfPageCount(pdfPath) {
  try {
    const { stdout } = await run('pdfinfo', [pdfPath])
    const m = String(stdout || '').match(/^\s*Pages:\s*(\d+)/m)
    const n = m ? parseInt(m[1], 10) : 0
    return Number.isFinite(n) && n > 0 ? n : 1
  } catch (_) {
    return 1
  }
}

/**
 * Detect whether page 1 of a PDF already contains the student name.
 * This avoids unnecessary overlay stamping (which can cause encoding/offset artifacts).
 */
async function pdfContainsName(pdfPath, studentName) {
  const needle = normalizeForSearch(studentName)
  if (!needle) return false

  try {
    const { stdout } = await run('pdftotext', ['-f', '1', '-l', '1', '-enc', 'UTF-8', pdfPath, '-'])
    const haystack = normalizeForSearch(stdout)
    return haystack.includes(needle)
  } catch (e) {
    console.warn('[AMC] pdftotext name detection failed, fallback to stamp:', e.message)
    return false
  }
}

/**
 * Compute dynamic stamp coordinates for candidate name by area:
 * - header: initial position used on cover page fallback
 * - footer: compact position for continuation pages
 */
async function getNameStampLayout(examId, area = 'footer') {
  const r = await pool.query(
    `SELECT page_margin_top_mm, page_margin_bottom_mm, page_margin_left_mm, page_margin_right_mm, language
     FROM exams WHERE id=$1`,
    [examId]
  )
  const row = r.rows[0] || {}

  const topMm = clampInt(row.page_margin_top_mm, 25, 80, 25)
  const bottomMm = clampInt(row.page_margin_bottom_mm, 25, 80, 25)
  const leftMm = clampInt(row.page_margin_left_mm, 15, 40, 15)
  const rightMm = clampInt(row.page_margin_right_mm, 15, 40, 15)
  const isArabic = (row.language || 'fr').trim() === 'ar'

  // A4 in PostScript points.
  const pageWidthPt = 595.28
  const pageHeightPt = 841.89
  const mmToPt = 72 / 25.4

  const leftPt = leftMm * mmToPt
  const rightPt = rightMm * mmToPt
  const textWidthPt = Math.max(120, pageWidthPt - leftPt - rightPt)

  if (area === 'header') {
    const x = isArabic
      ? ((leftMm + 15) * mmToPt)
      : (leftPt + textWidthPt * 0.5 + 4.5)
    const nameTopBiasMm = 12.5
    const y = pageHeightPt - ((topMm + nameTopBiasMm) * mmToPt)
    return {
      x: clampFloat(x, 24, pageWidthPt - 120),
      y: clampFloat(y, 60, pageHeightPt - 40),
      fontSize: 11,
    }
  }

  // Footer placement (inside bottom margin), left-aligned for readability.
  const x = leftPt + 4
  const y = (bottomMm * mmToPt) - 8
  return {
    x: clampFloat(x, 24, pageWidthPt - 180),
    y: clampFloat(y, 24, pageHeightPt - 40),
    fontSize: 8,
  }
}

/**
 * Stamp a student name onto selected pages of a copy PDF using pikepdf (Python).
 * The name is appended as a content stream using the page's existing R18 font
 * (LinLibertine, Type0 / Identity-H CID encoding).
 * Coordinates are provided by getNameStampLayout() using configured margins.
 */
async function stampNameOnPdf(inputPdf, outputPdf, studentName, layout = {}, pages = []) {
  const tmpScript = path.join('/tmp', `amc_stamp_${Date.now()}.py`)
  const posX = Number.isFinite(Number(layout.x)) ? Number(layout.x) : 302
  const posY = Number.isFinite(Number(layout.y)) ? Number(layout.y) : 710
  const fontSize = Number.isFinite(Number(layout.fontSize)) ? Number(layout.fontSize) : 11
  const pageSpec = Array.isArray(pages) && pages.length
    ? pages.map(n => Math.max(1, parseInt(n, 10) || 0)).join(',')
    : '1'

  const pyScript = `import pikepdf, sys
from pikepdf import Dictionary, Name, Array

pdf  = pikepdf.open(sys.argv[1])
name = sys.argv[2]
pages_spec = sys.argv[6]
target = []
if pages_spec and pages_spec.lower() != 'all':
    for tok in pages_spec.split(','):
        tok = tok.strip()
        if tok.isdigit():
            p = int(tok)
            if 1 <= p <= len(pdf.pages):
                target.append(p - 1)
if not target:
    target = [0]

def to_winansi(text):
    result = []
    for c in text:
        try:
            b = c.encode('latin-1')
            ch = b.decode('latin-1')
            if ch == chr(92): result.append(chr(92) + chr(92))
            elif ch == '(':   result.append(chr(92) + '(')
            elif ch == ')':   result.append(chr(92) + ')')
            else:             result.append(ch)
        except (UnicodeEncodeError, ValueError):
            result.append('?')
    return '(' + ''.join(result) + ')'

lit = to_winansi(name)

helvetica_font = Dictionary(
    Type=Name('/Font'),
    Subtype=Name('/Type1'),
    BaseFont=Name('/Helvetica-Bold'),
    Encoding=Name('/WinAnsiEncoding'),
)
font_obj = pdf.make_indirect(helvetica_font)
x = float(sys.argv[3])
y = float(sys.argv[4])
fs = float(sys.argv[5])
stream_data = ('q\\nBT\\n/StampFont ' + str(fs) + ' Tf\\n0 g\\n' + str(x) + ' ' + str(y) + ' Td\\n' + lit + ' Tj\\nET\\nQ\\n').encode('latin-1')

for idx in target:
    page = pdf.pages[idx]
    if '/Resources' not in page:
        page['/Resources'] = Dictionary()
    if '/Font' not in page['/Resources']:
        page['/Resources']['/Font'] = Dictionary()
    page['/Resources']['/Font']['/StampFont'] = font_obj
    overlay = pdf.make_stream(stream_data)
    existing = page['/Contents']
    if isinstance(existing, pikepdf.Array):
        page['/Contents'] = pikepdf.Array([*existing, overlay])
    else:
        page['/Contents'] = pikepdf.Array([existing, overlay])

pdf.save(sys.argv[7])
`

  fs.writeFileSync(tmpScript, pyScript, 'utf-8')
  try {
    await run('python3', [tmpScript, inputPdf, studentName, String(posX), String(posY), String(fontSize), pageSpec, outputPdf])
  } finally {
    try { fs.unlinkSync(tmpScript) } catch (_) {}
  }
}

/**
 * 4. Analyse: OMR analysis of uploaded scans
 *    --projet  <dir>   → project dir (required: used to locate layout data)
 *    --data    <dir>   → data dir
 *    --cr      <dir>   → capture/cr dir
 *    --tol-marque      → mark darkness tolerance
 *    --n-procs         → parallel processes (0 = auto)
 *    <scan files…>     → positional args (must have safe filenames)
 */
async function analyseScanFiles(examId, files, options = {}) {
  const dir      = projectDir(examId)
  const dataDir  = path.join(dir, 'data')
  const crDir    = path.join(dir, 'cr')
  const safeDir  = path.join(dir, 'scans_safe')
  const sourceFiles = (files || []).filter(Boolean)

  ensureDirs(crDir, safeDir)

  if (!sourceFiles.length) throw new Error('Aucun scan fourni pour analyse')

  const scanFiles = []
  const prefix = String(options.progressionId || 'analyse-targeted').replace(/[^a-z0-9_-]/gi, '_')
  const stamp = Date.now()
  for (let i = 0; i < sourceFiles.length; i++) {
    const src = sourceFiles[i]
    if (!fs.existsSync(src)) throw new Error(`Scan introuvable: ${src}`)
    const ext = path.extname(src).toLowerCase()
    const safeName = `${prefix}_${stamp}_${String(i + 1).padStart(3, '0')}${ext}`
    const safePath = path.join(safeDir, safeName)
    fs.copyFileSync(src, safePath)
    scanFiles.push(safePath)
  }

  const result = await amc('analyse', [
    '--projet',     dir,
    '--data',       dataDir,
    '--cr',         crDir,
    '--tol-marque', '0.2,0.2',
    '--n-procs',    '0',
    '--progression-id', options.progressionId || 'analyse-targeted',
    ...scanFiles,
  ], dir)

  return { ok: true, scans_analysed: scanFiles.length, ...result }
}

async function analyseScan(examId) {
  const dir      = projectDir(examId)
  const dataDir  = path.join(dir, 'data')
  const crDir    = path.join(dir, 'cr')
  const scansDir = path.join(dir, 'scans')
  const safeDir  = path.join(dir, 'scans_safe')

  ensureDirs(crDir, safeDir)

  // Collect original scan files
  const rawFiles = fs.readdirSync(scansDir)
    .filter(f => /\.(pdf|jpg|jpeg|png|tif|tiff)$/i.test(f))

  if (!rawFiles.length) throw new Error('Aucun scan trouvé dans le dossier scans')

  // Copy scans to safe filenames (no spaces, parentheses or special chars)
  const scanFiles = []
  for (let i = 0; i < rawFiles.length; i++) {
    const ext      = path.extname(rawFiles[i]).toLowerCase()
    const safeName = `scan_${String(i + 1).padStart(4, '0')}${ext}`
    const safePath = path.join(safeDir, safeName)
    fs.copyFileSync(path.join(scansDir, rawFiles[i]), safePath)
    scanFiles.push(safePath)
  }

  const result = await amc('analyse', [
    '--projet',     dir,
    '--data',       dataDir,
    '--cr',         crDir,
    '--tol-marque', '0.2,0.2',
    '--n-procs',    '0',
    '--progression-id', 'analyse',
    ...scanFiles,
  ], dir)

  return { ok: true, scans_analysed: scanFiles.length, ...result }
}

/**
 * 5. Note: compute scores
 *    AMC-note reads capture_zone + scoring.sqlite to compute marks.
 *    It also decodes the \AMCcode grid digits from scoring_title entries
 *    named "matricule[N]" (squarebrackets format) → populates scoring_code.
 *    scoring_code is then used by association-auto to link copies to students.
 *
 *    --data     <dir>  → data dir
 *    --seuil    <n>    → min darkness ratio to count a box as ticked (0.0–1.0)
 *    --seuil-up <n>    → max darkness ratio (above = fully filled, not ambiguous)
 */
async function noteExam(examId) {
  const dir     = projectDir(examId)
  const dataDir = path.join(dir, 'data')

  const result = await amc('note', [
    '--data',           dataDir,
    '--seuil',          '0.15',
    '--seuil-up',       '1.0',
    '--progression-id', 'note',
  ], dir)

  await pool.query('UPDATE exams SET status=$1 WHERE id=$2', ['corrected', examId])
  return { ok: true, ...result }
}

/**
 * 6. Association-auto: link student identifiers to their copies
 *    Correct options (from AMC-association-auto.pl.in):
 *      --data      <dir>   → data dir         (option: data:dir / data)
 *      --liste     <file>  → students CSV     (option: listeetudiants / liste)
 *      --liste-key <col>   → CSV key column   (option: liste_key / liste-key)
 *      --notes-id  <col>   → code column name (option: assoc_code / notes-id)
 *
 *    Named mode:     AMC-imprime already pre-assigned each copy via \AMCassociation
 *                    when the PDFs were generated. The associations are already stored
 *                    in association.sqlite. We only need to update the students CSV and
 *                    run association-auto with list-key=nom_complet to confirm links.
 *    Anonymous mode: association-auto reads scoring_code (populated by AMC-note from
 *                    the \AMCcode digit grid) and matches against matricule in CSV.
 */
async function associateStudents(examId) {
  const dir      = projectDir(examId)
  const dataDir  = path.join(dir, 'data')
  const listPath = path.join(dir, 'students.csv')
  const copyMode = await getCopyMode(examId)

  // Always regenerate CSV to ensure it's in sync with DB
  await writeStudentsCsv(examId, listPath)

  if (copyMode === 'named') {
    // In named mode, associations were pre-filled in association.sqlite during
    // generateCopies (writeNamedAssociations). We just verify they are present
    // Always re-write associations in named mode to ensure copy=0 and
    // correct student order (never trust stale data from a previous run).
    const assocDb = path.join(dataDir, 'association.sqlite')
    const students = await getOrderedStudents(examId)
    const rows = students.map((s, i) => ({
      copyNum: i + 1,
      name: formatNamedCandidateDisplay(s),
    }))
    await writeAssociationRows(assocDb, rows)
    console.log(`[AMC] Named associations written: ${rows.length} entries (copy=0)`)

    return { ok: true, mode: 'named', associations: rows.length }
  }

  // Anonymous mode: link via matricule digit grid
  const assocKey = await getAssocKey(examId)
  const result = await amc('association-auto', [
    '--data',            dataDir,
    '--liste',           listPath,
    '--liste-key',       assocKey,   // column name in students.csv
    '--notes-id',        assocKey,   // \AMCcode name in LaTeX (must match scoring_code key)
    '--encodage-liste',  'utf-8',
  ], dir)

  return { ok: true, mode: 'anonymous', ...result }
}

/**
 * Keep AMC student artifacts in sync with DB after UI edits (add/remove/update).
 * - Regenerates students.csv from PostgreSQL.
 * - In named mode, prunes stale association.sqlite rows when the file exists.
 */
async function syncStudentsData(examId) {
  const dir = projectDir(examId)
  if (!fs.existsSync(dir)) {
    return { ok: true, projectExists: false, csvSynced: false, associationsSynced: false }
  }

  const dataDir = path.join(dir, 'data')
  const listPath = path.join(dir, 'students.csv')
  const assocDb = path.join(dataDir, 'association.sqlite')
  const copyMode = await getCopyMode(examId)

  await writeStudentsCsv(examId, listPath)

  let associationsSynced = false
  let associationsPruned = 0
  if (copyMode === 'named' && fs.existsSync(assocDb)) {
    const students = await getOrderedStudents(examId)
    const validNames = students.map(s => formatNamedCandidateDisplay(s))
    associationsPruned = await pruneNamedAssociations(assocDb, validNames)
    associationsSynced = true
  }

  return {
    ok: true,
    projectExists: true,
    csvSynced: true,
    mode: copyMode,
    associationsSynced,
    associationsPruned,
  }
}

/**
 * 7. Export: export results to ODS or CSV
 *    Correct options (from AMC-export.pl.in):
 *      --module    <name>  → export module (OpenDocument | CSV)
 *      --data      <dir>   → data dir      (option: data:dir / data)
 *      --fich-noms <file>  → students list (option: listeetudiants / fich-noms)
 *      --output    <file>  → output file
 *      --sort      l       → sort by name
 *      --useall    1       → include all students
 */
async function exportResults(examId, format = 'ods') {
  const dir       = projectDir(examId)
  const dataDir   = path.join(dir, 'data')
  const exportDir = path.join(dir, 'export')
  const listPath  = path.join(dir, 'students.csv')

  ensureDirs(exportDir)
  await writeStudentsCsv(examId, listPath)

  const moduleMap = { ods: 'ods', csv: 'CSV' }
  const moduleName = moduleMap[format] || 'CSV'
  const outputFile = path.join(exportDir, `results.${format}`)

  const result = await amc('export', [
    '--module',          moduleName,
    '--data',            dataDir,
    '--fich-noms',       listPath,
    '--encodage-liste',  'utf-8',
    '--output',          outputFile,
    '--sort',            'l',
    '--useall',          '1',
  ], dir)

  await pool.query('UPDATE exams SET status=$1 WHERE id=$2', ['exported', examId])
  return { ok: true, ...result, output: outputFile }
}

/**
 * 8. Annotate: generate annotated student copies
 *    Correct options (from AMC-annotate.pl.in):
 *      --data           <dir>   → data dir         (option: data:dir / data)
 *      --cr             <dir>   → cr dir           (option: cr:dir / cr)
 *      --subject        <pdf>   → subject PDF      (option: doc_question / subject)
 *      --names-file     <file>  → students list    (option: listeetudiants / names-file)
 *      --filename-model <tmpl>  → output template  (option: modele_regroupement / filename-model)
 *      --sort           l       → sort by name     (option: export_sort / sort)
 *      --verdict        <text>  → header verdict text on annotated copies
 */
async function annotate(examId) {
  const dir          = projectDir(examId)
  const dataDir      = path.join(dir, 'data')
  const crDir        = path.join(dir, 'cr')
  const annotatedDir = path.join(dir, 'annotated')
  const listPath     = path.join(dir, 'students.csv')
  const subjectPdf   = path.join(dir, 'exam.pdf')

  ensureDirs(annotatedDir)
  ensureDirs(path.join(crDir, 'corrections', 'pdf'))
  if (!fs.existsSync(listPath)) await writeStudentsCsv(examId, listPath)

  // Check if any associations exist using Python (avoids shell quoting issues with Perl)
  const assocDb = path.join(dataDir, 'association.sqlite')
  const assocCount = await countNamedAssociations(assocDb)
  const hasAssociation = assocCount > 0

  const annotateArgs = [
    '--project',        dir,        // required so %PROJET resolves to project dir (scan paths)
    '--data',           dataDir,
    '--cr',             crDir,
    '--subject',        subjectPdf,
    '--pdf-dir',        annotatedDir,
    '--sort',           'l',
    '--verdict',        'Note: %s/%m (total score: %S/%M)',
    '--progression-id', 'annotate',
  ]
  if (hasAssociation) {
    annotateArgs.push('--names-file',     listPath)
    annotateArgs.push('--names-encoding', 'utf-8')
    annotateArgs.push('--filename-model', '(ID)-(N).pdf')
  } else {
    annotateArgs.push('--filename-model', 'copy-(N).pdf')
  }

  const result = await amc('annotate', annotateArgs, dir)

  // Merge all annotated PDFs into a single file for easy download
  const pdfFiles = fs.readdirSync(annotatedDir)
    .filter(f => f.endsWith('.pdf') && f !== 'all_corrected.pdf')
    .sort()
    .map(f => path.join(annotatedDir, f))

  const mergedPath = path.join(annotatedDir, 'all_corrected.pdf')
  if (pdfFiles.length > 0) {
    try {
      await run('qpdf', ['--empty', '--pages', ...pdfFiles, '--', mergedPath], dir)
    } catch (e) {
      console.warn('[AMC] qpdf merge failed:', e.message)
    }
  }

  return { ok: true, ...result, annotated_dir: annotatedDir }
}

/**
 * Report: return project status & cr directory listing
 */
async function getReport(examId) {
  const dir   = projectDir(examId)
  const crDir = path.join(dir, 'cr')
  const report = { project_dir: dir, files: {} }

  if (fs.existsSync(crDir)) {
    for (const fname of fs.readdirSync(crDir)) {
      const fpath = path.join(crDir, fname)
      const stat  = fs.statSync(fpath)
      if (stat.isFile() && stat.size < 200 * 1024) {
        try { report.files[fname] = await fsP.readFile(fpath, 'utf-8') } catch (_) {}
      }
    }
  }

  // DB exam status
  const r = await pool.query('SELECT status, updated_at FROM exams WHERE id=$1', [examId])
  if (r.rows.length) {
    report.status     = r.rows[0].status
    report.updated_at = r.rows[0].updated_at
  }

  return report
}

module.exports = {
  projectDir,
  getOrderedStudents,
  syncStudentsData,
  initProject,
  prepareProject,
  generateCopies,
  analyseScanFiles,
  analyseScan,
  noteExam,
  associateStudents,
  exportResults,
  annotate,
  getReport,
}
