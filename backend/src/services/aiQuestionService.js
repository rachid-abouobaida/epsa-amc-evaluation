/**
 * aiQuestionService.js
 * ====================
 * Service de génération de QCM par IA (OpenAI GPT-4o)
 *
 * Pipeline :
 *   1. Extraction du texte (Python pdfplumber / pdftotext / raw)
 *   2. Construction du prompt pédagogique
 *   3. Appel OpenAI (JSON mode strict)
 *   4. Validation & nettoyage des questions générées
 */

const { execFile } = require('child_process');
const path         = require('path');
const { promisify } = require('util');
const OpenAI       = require('openai');

const execFileAsync = promisify(execFile);

const EXTRACTOR_SCRIPT = path.join(__dirname, 'pdf_extractor.py');
const MAX_TEXT_CHARS   = 12000; // ~ 3000 tokens de contexte
const LETTERS          = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];

// ─── Initialisation du client OpenAI ─────────────────────────────────────────
function getOpenAIClient() {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey || apiKey.startsWith('sk-xxx')) {
    throw new Error('OPENAI_API_KEY non configurée. Ajoutez-la dans le fichier .env');
  }
  return new OpenAI({ apiKey });
}

// ─── 1. Extraction du texte du fichier ───────────────────────────────────────
async function extractText(filePath) {
  try {
    const { stdout } = await execFileAsync('python3', [EXTRACTOR_SCRIPT, filePath], {
      timeout: 60000,
      maxBuffer: 10 * 1024 * 1024, // 10 MB
    });
    const result = JSON.parse(stdout.trim());
    if (result.error) throw new Error(result.error);
    return result.text || '';
  } catch (err) {
    throw new Error(`Extraction du texte échouée : ${err.message}`);
  }
}

// ─── 2. Construction du prompt ────────────────────────────────────────────────
function buildPrompt({ courseText, numQuestions, numChoices, allowMultiple }) {
  const trimmedText = courseText.slice(0, MAX_TEXT_CHARS);
  const typeInstruction = allowMultiple
    ? 'Certaines questions peuvent avoir plusieurs bonnes réponses (choix multiple), d\'autres une seule (choix unique). Indique le type avec "question_type": "single" ou "multiple".'
    : 'Chaque question doit avoir exactement une seule bonne réponse. Utilise toujours "question_type": "single".';

  const letterList = LETTERS.slice(0, numChoices).join(', ');

  return `Tu es un expert pédagogique spécialisé dans la création d'évaluations. \
À partir du texte de cours fourni, génère exactement ${numQuestions} questions à choix multiples (QCM) en français.

Règles strictes :
- Chaque question doit avoir exactement ${numChoices} réponses distinctes (lettres : ${letterList})
- ${typeInstruction}
- Pour "single" : exactement 1 réponse avec "is_correct": true
- Pour "multiple" : entre 2 et ${numChoices - 1} réponses avec "is_correct": true
- Les distracteurs (mauvaises réponses) doivent être plausibles et proches du sujet
- Interdiction absolue d'utiliser des réponses méta de type "None of these answers are correct", "None of the above" ou "Aucune des réponses..."
- Questions claires, précises, sans ambiguïté
- Aucune formule LaTeX, aucun caractère spécial hors apostrophes et accents
- Longueur max de l'énoncé : 200 caractères
- Longueur max d'une réponse : 100 caractères
- Les questions doivent couvrir différents aspects du cours (pas toutes sur le même point)

Réponds UNIQUEMENT avec un tableau JSON valide, sans aucun texte avant ou après.
Format exact attendu :
[
  {
    "question_number": 1,
    "wording": "Énoncé de la question ?",
    "question_type": "single",
    "score_correct": 1,
    "score_wrong": 0,
    "score_empty": 0,
    "answers": [
      { "answer_letter": "A", "wording": "Réponse A", "is_correct": true },
      { "answer_letter": "B", "wording": "Réponse B", "is_correct": false },
      { "answer_letter": "C", "wording": "Réponse C", "is_correct": false },
      { "answer_letter": "D", "wording": "Réponse D", "is_correct": false }
    ]
  }
]

Texte du cours :
"""
${trimmedText}
"""`;
}

// ─── 3. Appel OpenAI ──────────────────────────────────────────────────────────
async function callOpenAI(prompt) {
  const openai = getOpenAIClient();

  const response = await openai.chat.completions.create({
    model: 'gpt-4o',
    messages: [
      {
        role: 'system',
        content: 'Tu es un assistant pédagogique expert en création de QCM. Tu réponds UNIQUEMENT en JSON valide, sans markdown, sans explications.',
      },
      { role: 'user', content: prompt },
    ],
    temperature: 0.7,
    max_tokens: 4000,
    response_format: { type: 'json_object' },
  });

  const raw = response.choices[0]?.message?.content || '{}';
  return raw;
}

// ─── 4. Parsing + validation ──────────────────────────────────────────────────
const LATEX_PATTERN = /\\[a-zA-Z]+\{|\\[a-zA-Z]+|\$[^$]*\$/g;
const FORBIDDEN_NONE_CHOICE_PATTERNS = [
  'none of these answers are correct',
  'none of the above',
  'aucune de ces reponses',
  'aucune des reponses',
  'aucune reponse',
  'toutes les reponses sont fausses',
  'all of the above',
];

function sanitizeText(str) {
  // Supprime les injections LaTeX potentielles
  return str.replace(LATEX_PATTERN, '').trim().slice(0, 300);
}

function normalizeForRuleCheck(str) {
  return String(str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function isForbiddenNoneChoice(str) {
  const normalized = normalizeForRuleCheck(str);
  if (!normalized) return false;
  return FORBIDDEN_NONE_CHOICE_PATTERNS.some(pattern => normalized.includes(pattern));
}

function validateQuestion(q, idx, numChoices) {
  const errors = [];

  if (!q.wording || typeof q.wording !== 'string' || q.wording.trim().length < 5) {
    errors.push(`Q${idx + 1}: énoncé manquant ou trop court`);
  }
  if (!['single', 'multiple'].includes(q.question_type)) {
    q.question_type = 'single'; // correction silencieuse
  }
  if (!Array.isArray(q.answers) || q.answers.length !== numChoices) {
    errors.push(`Q${idx + 1}: doit avoir exactement ${numChoices} réponses (reçu: ${q.answers?.length ?? 0})`);
    return { valid: false, errors };
  }

  const correctAnswers = q.answers.filter(a => a.is_correct === true);
  if (correctAnswers.length === 0) {
    errors.push(`Q${idx + 1}: aucune réponse correcte`);
  }
  if (q.question_type === 'single' && correctAnswers.length > 1) {
    // Auto-correction : garder uniquement la première bonne réponse
    let fixed = false;
    q.answers = q.answers.map(a => {
      if (a.is_correct && fixed) return { ...a, is_correct: false };
      if (a.is_correct) { fixed = true; return a; }
      return a;
    });
  }

  // Vérification longueurs + sanitisation
  q.wording = sanitizeText(q.wording);
  q.answers = q.answers.map((a, i) => ({
    answer_letter: LETTERS[i],
    wording:       sanitizeText(a.wording || `Réponse ${LETTERS[i]}`),
    is_correct:    !!a.is_correct,
  }));

  if (q.answers.some(a => isForbiddenNoneChoice(a.wording))) {
    errors.push(`Q${idx + 1}: option interdite "aucune réponse" détectée`);
  }

  // Scores par défaut
  q.score_correct = typeof q.score_correct === 'number' ? q.score_correct : 1;
  q.score_wrong   = typeof q.score_wrong   === 'number' ? q.score_wrong   : 0;
  q.score_empty   = typeof q.score_empty   === 'number' ? q.score_empty   : 0;

  return { valid: errors.length === 0, errors, question: q };
}

function parseAndValidate(rawJson, numQuestions, numChoices) {
  let parsed;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    throw new Error('La réponse OpenAI n\'est pas un JSON valide');
  }

  // OpenAI avec response_format:json_object encapsule parfois dans une clé
  let questions = Array.isArray(parsed)
    ? parsed
    : parsed.questions || parsed.qcm || parsed.items || Object.values(parsed)[0];

  if (!Array.isArray(questions)) {
    throw new Error('Format inattendu : le JSON ne contient pas un tableau de questions');
  }

  const validatedQuestions = [];
  const allErrors = [];

  questions.slice(0, numQuestions).forEach((q, idx) => {
    const result = validateQuestion(q, idx, numChoices);
    if (result.valid) {
      validatedQuestions.push({ ...result.question, question_number: validatedQuestions.length + 1 });
    } else {
      allErrors.push(...result.errors);
    }
  });

  if (validatedQuestions.length === 0) {
    throw new Error(`Aucune question valide générée. Erreurs : ${allErrors.join('; ')}`);
  }

  return { questions: validatedQuestions, warnings: allErrors };
}

// ─── 5. Point d'entrée principal ─────────────────────────────────────────────
/**
 * @param {object} opts
 * @param {string}  opts.filePath      – Chemin du fichier de cours (PDF, TXT, MD)
 * @param {string}  [opts.courseText]  – Texte brut si déjà extrait
 * @param {number}  opts.numQuestions  – Nombre de questions à générer
 * @param {number}  [opts.numChoices]  – Nombre de choix par question (défaut: 4)
 * @param {boolean} [opts.allowMultiple] – Autoriser les questions à choix multiple
 */
async function generateQuestions(opts) {
  const {
    filePath,
    courseText: providedText,
    numQuestions = 5,
    numChoices   = 4,
    allowMultiple = false,
  } = opts;

  if (numChoices < 2 || numChoices > 8) throw new Error('numChoices doit être entre 2 et 8');
  if (numQuestions < 1 || numQuestions > 30) throw new Error('numQuestions doit être entre 1 et 30');

  // Extraction du texte
  let courseText = providedText || '';
  if (!courseText && filePath) {
    console.log(`[AI] Extraction du texte depuis : ${filePath}`);
    courseText = await extractText(filePath);
  }
  if (!courseText || courseText.trim().length < 50) {
    throw new Error('Le texte extrait est trop court ou vide pour générer des questions');
  }

  console.log(`[AI] Génération de ${numQuestions} questions (${numChoices} choix, multiple=${allowMultiple}) — texte: ${courseText.length} chars`);

  // Prompt + appel OpenAI
  const prompt = buildPrompt({ courseText, numQuestions, numChoices, allowMultiple });
  const rawJson = await callOpenAI(prompt);

  // Validation
  const { questions, warnings } = parseAndValidate(rawJson, numQuestions, numChoices);

  console.log(`[AI] ${questions.length}/${numQuestions} questions valides générées`);
  if (warnings.length) console.warn('[AI] Avertissements:', warnings);

  return { questions, warnings, textLength: courseText.length };
}

module.exports = { generateQuestions, extractText };
