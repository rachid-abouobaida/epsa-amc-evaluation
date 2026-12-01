/**
 * ragService.js — Pipeline RAG local (Ollama + pgvector)
 * =======================================================
 *
 * Embeddings  : toujours local (nomic-embed-text via Ollama)
 * Génération  : Ollama local (mistral) OU Groq cloud (llama-3.3-70b)
 */

const fs      = require('fs');
const path    = require('path');
const axios   = require('axios');
const { pool } = require('../db');

// ─── Config Ollama ────────────────────────────────────────────────────────────
const OLLAMA_BASE_URL    = process.env.OLLAMA_BASE_URL    || 'http://ollama:11434';
const OLLAMA_MODEL       = process.env.OLLAMA_MODEL       || 'mistral';
const OLLAMA_EMBED_MODEL = process.env.OLLAMA_EMBED_MODEL || 'nomic-embed-text';

// ─── Config Groq ──────────────────────────────────────────────────────────────
const GROQ_API_KEY = process.env.GROQ_API_KEY || '';
const GROQ_MODEL   = process.env.GROQ_MODEL   || 'llama-3.3-70b-versatile';
const GROQ_API_URL = 'https://api.groq.com/openai/v1/chat/completions';

// ─── Config chunking ──────────────────────────────────────────────────────────
const CHUNK_SIZE    = 600;   // caractères par chunk
const CHUNK_OVERLAP = 100;   // chevauchement entre chunks
const TOP_K_CHUNKS  = 6;     // nombre de chunks récupérés pour le contexte

// ─── Lettres de réponse disponibles ──────────────────────────────────────────
const LETTERS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];

// ══════════════════════════════════════════════════════════════════════════════
// ÉTAPE 1 — Extraction du texte
// ══════════════════════════════════════════════════════════════════════════════

async function extractText(filePath) {
  const ext = path.extname(filePath).toLowerCase();

  if (ext === '.pdf') {
    // Utiliser pdf-parse (Node.js natif, pas de dépendance Python pour cette étape)
    const pdfParse = require('pdf-parse');
    const buffer   = fs.readFileSync(filePath);
    const data     = await pdfParse(buffer);
    if (!data.text || data.text.trim().length < 30) {
      throw new Error('Le PDF ne contient pas de texte extractible (PDF image/scanné)');
    }
    return { text: data.text, pages: data.numpages };
  }

  if (['.txt', '.md'].includes(ext)) {
    const text = fs.readFileSync(filePath, 'utf-8');
    return { text, pages: 1 };
  }

  throw new Error(`Format non supporté : ${ext}. Utilisez PDF, TXT ou MD.`);
}

// ══════════════════════════════════════════════════════════════════════════════
// ÉTAPE 2 — Chunking
// ══════════════════════════════════════════════════════════════════════════════

function chunkText(text) {
  // Nettoyage basique
  const cleaned = text
    .replace(/\r\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();

  const chunks = [];
  let start = 0;

  while (start < cleaned.length) {
    let end = start + CHUNK_SIZE;

    // Couper proprement à la fin d'une phrase ou d'un paragraphe
    if (end < cleaned.length) {
      const breakpoints = ['\n\n', '.\n', '. ', '\n', ' '];
      for (const bp of breakpoints) {
        const idx = cleaned.lastIndexOf(bp, end);
        if (idx > start + CHUNK_SIZE * 0.5) {
          end = idx + bp.length;
          break;
        }
      }
    }

    const chunk = cleaned.slice(start, end).trim();
    if (chunk.length > 30) {
      chunks.push(chunk);
    }

    start = end - CHUNK_OVERLAP;
    if (start >= cleaned.length) break;
  }

  return chunks;
}

// ══════════════════════════════════════════════════════════════════════════════
// ÉTAPE 3 — Embeddings via Ollama (nomic-embed-text)
// ══════════════════════════════════════════════════════════════════════════════

async function getEmbedding(text) {
  try {
    const response = await axios.post(
      `${OLLAMA_BASE_URL}/api/embeddings`,
      { model: OLLAMA_EMBED_MODEL, prompt: text },
      { timeout: 30000 }
    );
    return response.data.embedding; // array de floats (dimension 768)
  } catch (err) {
    throw new Error(`Erreur embedding Ollama : ${err.message}`);
  }
}

async function getEmbeddingsBatch(texts) {
  // Traitement séquentiel pour ne pas surcharger Ollama
  const embeddings = [];
  for (let i = 0; i < texts.length; i++) {
    console.log(`[RAG] Embedding chunk ${i + 1}/${texts.length}…`);
    const emb = await getEmbedding(texts[i]);
    embeddings.push(emb);
  }
  return embeddings;
}

// ══════════════════════════════════════════════════════════════════════════════
// ÉTAPE 4 — Stockage pgvector
// ══════════════════════════════════════════════════════════════════════════════

async function storeChunks(examId, filename, chunks, embeddings) {
  // Supprimer les anciens chunks pour ce fichier + examen
  await pool.query(
    'DELETE FROM course_chunks WHERE exam_id=$1 AND filename=$2',
    [examId, filename]
  );

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    for (let i = 0; i < chunks.length; i++) {
      // pgvector accepte le format string '[f1,f2,...]'
      const vectorStr = `[${embeddings[i].join(',')}]`;
      await client.query(
        `INSERT INTO course_chunks(exam_id, filename, chunk_index, content, embedding)
         VALUES($1, $2, $3, $4, $5::vector)`,
        [examId, filename, i, chunks[i], vectorStr]
      );
    }
    await client.query('COMMIT');
    console.log(`[RAG] ${chunks.length} chunks stockés pour exam #${examId}`);
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

// ══════════════════════════════════════════════════════════════════════════════
// ÉTAPE 5 — Recherche sémantique (cosine similarity)
// ══════════════════════════════════════════════════════════════════════════════

async function retrieveRelevantChunks(examId, queryEmbedding, topK = TOP_K_CHUNKS) {
  const vectorStr = `[${queryEmbedding.join(',')}]`;

  const result = await pool.query(
    `SELECT content, chunk_index,
            1 - (embedding <=> $1::vector) AS similarity
     FROM course_chunks
     WHERE exam_id = $2
     ORDER BY embedding <=> $1::vector
     LIMIT $3`,
    [vectorStr, examId, topK]
  );

  return result.rows; // [{ content, chunk_index, similarity }]
}

// ══════════════════════════════════════════════════════════════════════════════
// ÉTAPE 6 — Génération QCM via Ollama (mistral)
// ══════════════════════════════════════════════════════════════════════════════

function buildPrompt(context, numQuestions, numChoices, allowMultiple, language = 'fr') {
  const isAr       = language === 'ar';
  const letterList = LETTERS.slice(0, numChoices).join(', ');

  const typeInstruction = allowMultiple
    ? isAr
      ? `بعض الأسئلة يمكن أن يكون لها إجابات صحيحة متعددة ("question_type": "multiple")، وأخرى إجابة واحدة فقط ("question_type": "single").`
      : `Certaines questions peuvent avoir plusieurs bonnes réponses ("question_type": "multiple"), d'autres une seule ("question_type": "single").`
    : isAr
      ? `كل سؤال له إجابة صحيحة واحدة فقط. استخدم دائماً "question_type": "single".`
      : `Toutes les questions ont exactement une seule bonne réponse. Utilise toujours "question_type": "single".`;

  const langInstruction = isAr
    ? `بالعربية الفصحى (اللغة العربية الكلاسيكية)`
    : `en français`;

  const intro = isAr
    ? `أنت خبير تعليمي. استناداً إلى نص الدرس أدناه فقط، أنشئ تماماً ${numQuestions} سؤالاً من نوع الاختيار من متعدد ${langInstruction}.`
    : `Tu es un expert pédagogique. En te basant UNIQUEMENT sur le texte de cours ci-dessous, génère exactement ${numQuestions} questions QCM ${langInstruction}.`;

  const rules = isAr
    ? `القواعد المطلقة :
- كل سؤال له تماماً ${numChoices} إجابات (الأحرف : ${letterList})
- ${typeInstruction}
- لـ "single" : إجابة واحدة فقط بـ "is_correct": true، والبقية "is_correct": false
- لـ "multiple" : بين 2 و${numChoices - 1} إجابة بـ "is_correct": true
- الحقل يُسمى "is_correct" (وليس "correct" أو "صحيح")
- القيمة منطقية : true أو false (بدون علامات اقتباس)
- يجب أن تكون الإجابات المشتتة معقولة ومرتبطة بالموضوع
- لا LaTeX، ولا أحرف خاصة
- الحد الأقصى لطول السؤال: 200 حرف، الحد الأقصى لطول الإجابة: 100 حرف
- الأسئلة مستمدة فقط من النص المقدم
⚠️ مهم: يجب أن تُكتب جميع الأسئلة وجميع الإجابات بالعربية الفصحى.`
    : `Règles ABSOLUES :
- Chaque question a exactement ${numChoices} réponses (lettres : ${letterList})
- ${typeInstruction}
- Pour "single" : EXACTEMENT 1 réponse avec "is_correct": true, toutes les autres "is_correct": false
- Pour "multiple" : entre 2 et ${numChoices - 1} réponses avec "is_correct": true
- Le champ s'appelle "is_correct" (pas "correct", pas "correcte", pas "bonne_reponse")
- Valeur booléenne : true ou false (pas de guillemets, pas de 0/1)
- Les distracteurs doivent être plausibles et liés au sujet
- Interdiction absolue d'utiliser des réponses méta de type "None of these answers are correct", "None of the above" ou "Aucune des réponses..."
- Aucun LaTeX, aucun caractère spécial
- Longueur max énoncé : 200 caractères, longueur max réponse : 100 caractères
- Questions uniquement issues du texte fourni`;

  const formatSample = isAr
    ? `[
  {
    "question_number": 1,
    "wording": "نص السؤال؟",
    "question_type": "single",
    "score_correct": 1,
    "score_wrong": 0,
    "score_empty": 0,
    "answers": [
      { "answer_letter": "A", "wording": "الإجابة الصحيحة", "is_correct": true },
      { "answer_letter": "B", "wording": "إجابة خاطئة", "is_correct": false },
      { "answer_letter": "C", "wording": "إجابة خاطئة", "is_correct": false },
      { "answer_letter": "D", "wording": "إجابة خاطئة", "is_correct": false }
    ]
  }
]`
    : `[
  {
    "question_number": 1,
    "wording": "Énoncé de la question ?",
    "question_type": "single",
    "score_correct": 1,
    "score_wrong": 0,
    "score_empty": 0,
    "answers": [
      { "answer_letter": "A", "wording": "Bonne réponse", "is_correct": true },
      { "answer_letter": "B", "wording": "Mauvaise réponse", "is_correct": false },
      { "answer_letter": "C", "wording": "Mauvaise réponse", "is_correct": false },
      { "answer_letter": "D", "wording": "Mauvaise réponse", "is_correct": false }
    ]
  }
]`;

  const courseLabel    = isAr ? '### نص الدرس :' : '### TEXTE DU COURS :';
  const courseEndLabel = isAr ? '### نهاية النص' : '### FIN DU TEXTE';
  const jsonLabel      = isAr ? 'مصفوفة JSON :' : 'Tableau JSON :';
  const replyOnly      = isAr
    ? 'أجب فقط بمصفوفة JSON صالحة، بدون أي نص قبلها أو بعدها، بدون markdown، بدون تعليقات.'
    : 'Réponds UNIQUEMENT avec un tableau JSON valide, SANS texte avant ou après, SANS balises markdown, SANS commentaires.';

  return `${intro}

${rules}

${replyOnly}

Format exact à respecter :
${formatSample}

${courseLabel}
${context}
${courseEndLabel}

${jsonLabel}`;
}

async function generateWithOllama(prompt) {
  console.log(`[RAG] Génération avec ${OLLAMA_MODEL}…`);
  try {
    const response = await axios.post(
      `${OLLAMA_BASE_URL}/api/generate`,
      {
        model:  OLLAMA_MODEL,
        prompt: prompt,
        stream: false,
        options: {
          temperature: 0.3,
          num_predict: 6000,
          // PAS de stop tokens — ils coupent le JSON en plein milieu
        },
      },
      { timeout: 180000 }
    );
    const raw = response.data.response || '';
    console.log('[RAG] Réponse brute Ollama (500 premiers chars) :', raw.slice(0, 500));
    return raw;
  } catch (err) {
    throw new Error(`Erreur génération Ollama : ${err.message}`);
  }
}

async function generateWithGroq(prompt) {
  if (!GROQ_API_KEY) throw new Error('GROQ_API_KEY non configurée. Ajoutez-la dans le fichier .env');
  console.log(`[RAG] Génération avec Groq (${GROQ_MODEL})…`);
  try {
    const response = await axios.post(
      GROQ_API_URL,
      {
        model:       GROQ_MODEL,
        messages:    [{ role: 'user', content: prompt }],
        temperature: 0.3,
        max_tokens:  6000,
      },
      {
        headers: {
          'Authorization': `Bearer ${GROQ_API_KEY}`,
          'Content-Type':  'application/json',
        },
        timeout: 60000, // Groq répond en ~2-5s
      }
    );
    const raw = response.data.choices?.[0]?.message?.content || '';
    console.log('[RAG] Réponse brute Groq (500 premiers chars) :', raw.slice(0, 500));
    return raw;
  } catch (err) {
    const detail = err.response?.data?.error?.message || err.message;
    throw new Error(`Erreur génération Groq : ${detail}`);
  }
}

// ══════════════════════════════════════════════════════════════════════════════
// ÉTAPE 7 — Validation & nettoyage des questions
// ══════════════════════════════════════════════════════════════════════════════

const LATEX_RE = /\\[a-zA-Z]+\{|\\[a-zA-Z]+|\$[^$]*\$/g;
const FORBIDDEN_NONE_CHOICE_PATTERNS = [
  'none of these answers are correct',
  'none of the above',
  'aucune de ces reponses',
  'aucune des reponses',
  'aucune reponse',
  'toutes les reponses sont fausses',
  'all of the above',
];

function sanitize(str, maxLen = 300) {
  return (str || '').replace(LATEX_RE, '').replace(/[<>]/g, '').trim().slice(0, maxLen);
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

function parseAndValidate(rawText, numQuestions, numChoices) {
  // Nettoyer les balises markdown éventuelles
  const cleaned = rawText
    .replace(/```json\s*/gi, '')
    .replace(/```\s*/g, '')
    .trim();

  // Extraire le tableau JSON (premier [ jusqu'au dernier ] )
  const start = cleaned.indexOf('[');
  const end   = cleaned.lastIndexOf(']');
  if (start === -1 || end === -1 || end <= start) {
    throw new Error(
      'Ollama n\'a pas retourné de tableau JSON valide. Début de réponse : ' +
      rawText.slice(0, 300)
    );
  }
  const jsonStr = cleaned.slice(start, end + 1);

  let parsed;
  try {
    parsed = JSON.parse(jsonStr);
  } catch (e) {
    throw new Error('JSON invalide dans la réponse Ollama : ' + e.message +
      '\nDébut JSON : ' + jsonStr.slice(0, 200));
  }

  if (!Array.isArray(parsed)) {
    throw new Error('La réponse JSON n\'est pas un tableau');
  }

  const validated = [];
  const warnings  = [];

  for (let i = 0; i < Math.min(parsed.length, numQuestions); i++) {
    const q = parsed[i];

    if (!q.wording || q.wording.trim().length < 5) {
      warnings.push(`Q${i + 1}: énoncé trop court — ignorée`); continue;
    }

    const answers = q.answers || q.reponses || q.choices || [];
    if (!Array.isArray(answers) || answers.length < 2) {
      warnings.push(`Q${i + 1}: pas de tableau answers — ignorée`); continue;
    }

    // Normaliser is_correct : mistral peut utiliser "correct", "correcte", 1/0, "true"/"false"
    let normalizedAnswers = answers.map(a => {
      const raw = a.is_correct ?? a.correct ?? a.correcte ?? a.bonne_reponse ?? false;
      const isCorrect = raw === true || raw === 1 || raw === 'true' || raw === 'oui' || raw === 'yes';
      return { ...a, is_correct: isCorrect };
    });

    const beforeFilterCount = normalizedAnswers.length;
    normalizedAnswers = normalizedAnswers.filter(a => !isForbiddenNoneChoice(a.wording || a.text || a.reponse || ''));
    if (normalizedAnswers.length < beforeFilterCount) {
      warnings.push(`Q${i + 1}: option "aucune réponse" supprimée`);
    }
    if (normalizedAnswers.length < numChoices) {
      warnings.push(`Q${i + 1}: réponses insuffisantes après suppression de l'option "aucune réponse" — ignorée`);
      continue;
    }

    // Compter les bonnes réponses après normalisation
    const correctCount = normalizedAnswers.filter(a => a.is_correct).length;
    if (correctCount === 0) {
      // Dernier recours : si le champ "correct_answer" ou "correct_letter" est présent au niveau question
      const correctLetter = q.correct_answer || q.correct_letter || q.correct || q.bonne_reponse || '';
      if (correctLetter) {
        const fixed = normalizedAnswers.map(a => ({
          ...a,
          is_correct: (a.answer_letter || a.letter || '').toUpperCase() === correctLetter.toUpperCase(),
        }));
        if (fixed.some(a => a.is_correct)) {
          pushValidated(validated, q, fixed, numChoices, warnings, i);
          continue;
        }
      }
      warnings.push(`Q${i + 1}: aucune bonne réponse même après normalisation — ignorée`);
      continue;
    }

    // Auto-correction single → garder seulement la première bonne réponse
    const qType = ['single', 'multiple'].includes(q.question_type) ? q.question_type : 'single';
    let fixedAnswers = normalizedAnswers;
    if (qType === 'single' && correctCount > 1) {
      let found = false;
      fixedAnswers = normalizedAnswers.map(a => {
        if (a.is_correct && !found) { found = true; return a; }
        return { ...a, is_correct: false };
      });
    }

    pushValidated(validated, q, fixedAnswers, numChoices, warnings, i);
  }

  if (validated.length === 0) {
    throw new Error(`Aucune question valide. Avertissements : ${warnings.join(' | ')}`);
  }

  return { questions: validated, warnings };
}

// Helper interne pour pousser une question validée
function pushValidated(validated, q, answers, numChoices, warnings, i) {
  // Ajuster le nombre de réponses si différent de numChoices (tronquer ou ignorer)
  if (answers.length !== numChoices) {
    warnings.push(`Q${i + 1}: ${answers.length} réponses au lieu de ${numChoices} — ajustée`);
  }

  const qType = ['single', 'multiple'].includes(q.question_type) ? q.question_type : 'single';
  validated.push({
    question_number: validated.length + 1,
    wording:         sanitize(q.wording, 200),
    question_type:   qType,
    score_correct:   typeof q.score_correct === 'number' ? q.score_correct : 1,
    score_wrong:     typeof q.score_wrong   === 'number' ? q.score_wrong   : 0,
    score_empty:     typeof q.score_empty   === 'number' ? q.score_empty   : 0,
    answers: answers.map((a, idx) => ({
      answer_letter: LETTERS[idx] || String.fromCharCode(65 + idx),
      wording:       sanitize(a.wording || a.text || a.reponse || '', 100),
      is_correct:    !!a.is_correct,
    })),
  });
}

// ══════════════════════════════════════════════════════════════════════════════
// ÉTAPE 8 — Insertion en base de données
// ══════════════════════════════════════════════════════════════════════════════

async function insertQuestions(examId, questions, startNumber) {
  const client = await pool.connect();
  const inserted = [];
  try {
    await client.query('BEGIN');
    for (let i = 0; i < questions.length; i++) {
      const q = { ...questions[i], question_number: startNumber + i };
      const qr = await client.query(
        `INSERT INTO questions(exam_id, question_number, wording, question_type,
                               score_correct, score_wrong, score_empty)
         VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
        [examId, q.question_number, q.wording, q.question_type,
         q.score_correct, q.score_wrong, q.score_empty]
      );
      const answers = [];
      for (const a of q.answers) {
        const ar = await client.query(
          `INSERT INTO answers(question_id, answer_letter, wording, is_correct)
           VALUES($1,$2,$3,$4) RETURNING *`,
          [qr.rows[0].id, a.answer_letter, a.wording, a.is_correct]
        );
        answers.push(ar.rows[0]);
      }
      inserted.push({ ...qr.rows[0], answers });
    }
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
  return inserted;
}

// ══════════════════════════════════════════════════════════════════════════════
// POINT D'ENTRÉE PRINCIPAL
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Pipeline RAG complet :
 * Extraction → Chunking → Embeddings → Stockage → Recherche → Génération → Validation → DB
 */
async function generateQuestionsRAG(opts) {
  const {
    examId,
    filePath,
    courseText: providedText,
    numQuestions  = 5,
    numChoices    = 4,
    allowMultiple = false,
    filename      = 'cours',
    provider      = 'ollama',  // 'ollama' | 'groq'
    language      = 'fr',      // 'fr' | 'ar'
    onProgress    = () => {},
  } = opts;

  if (numQuestions < 1 || numQuestions > 30) throw new Error('numQuestions doit être entre 1 et 30');
  if (numChoices  < 2 || numChoices  >  8) throw new Error('numChoices doit être entre 2 et 8');

  // ── Étape 1 : Vérifier si des chunks existent déjà en base ───────────────────
  const existingChunksRes = await pool.query(
    'SELECT COUNT(*) AS count FROM course_chunks WHERE exam_id=$1',
    [examId]
  );
  const existingChunks = parseInt(existingChunksRes.rows[0].count, 10);
  const hasExistingChunks = existingChunks > 0;

  // Si un fichier ou du texte est fourni → re-indexer (étapes 1-4)
  // Sinon → utiliser les chunks déjà stockés en pgvector (sauter étapes 1-4)
  let fullText = providedText || '';
  let pages = 1;

  if (filePath || fullText.trim()) {
    // ── Étape 1 : Extraction ──────────────────────────────────────────────────
    onProgress('extraction', 'Extraction du texte…');
    if (!fullText && filePath) {
      const extracted = await extractText(filePath);
      fullText = extracted.text;
      pages    = extracted.pages;
    }
    if (fullText.trim().length < 50) {
      throw new Error('Texte trop court pour générer des questions (minimum 50 caractères)');
    }
    console.log(`[RAG] Texte extrait : ${fullText.length} chars, ${pages} pages`);

    // ── Étape 2 : Chunking ────────────────────────────────────────────────────
    onProgress('chunking', 'Découpage en segments…');
    const chunks = chunkText(fullText);
    console.log(`[RAG] ${chunks.length} chunks créés`);

    // ── Étape 3 : Embeddings ──────────────────────────────────────────────────
    onProgress('embedding', `Calcul des embeddings (${chunks.length} chunks)…`);
    const embeddings = await getEmbeddingsBatch(chunks);

    // ── Étape 4 : Stockage pgvector ───────────────────────────────────────────
    onProgress('storing', 'Stockage dans pgvector…');
    await storeChunks(examId, filename, chunks, embeddings);

    console.log(`[RAG] ${chunks.length} chunks re-indexés pour exam #${examId}`);
  } else if (!hasExistingChunks) {
    throw new Error(
      'Aucune ressource indexée pour cet examen. ' +
      'Ajoutez des fichiers dans l\'onglet "Ressources RAG" avant de générer des QCM.'
    );
  } else {
    onProgress('retrieving', `Utilisation des ${existingChunks} chunks existants en pgvector…`);
    console.log(`[RAG] Utilisation des ${existingChunks} chunks existants pour exam #${examId}`);
  }


  // ── Étape 5 : Requête de recherche sémantique ───────────────────────────────
  onProgress('retrieving', 'Recherche des passages pertinents…');
  const queryText = `Générer ${numQuestions} questions QCM à partir de ce cours`;
  const queryEmb  = await getEmbedding(queryText);
  const relevantChunks = await retrieveRelevantChunks(examId, queryEmb, TOP_K_CHUNKS);

  if (relevantChunks.length === 0) {
    throw new Error('Aucun chunk trouvé dans pgvector. Vérifiez que les embeddings ont été stockés.');
  }

  const context = relevantChunks
    .sort((a, b) => a.chunk_index - b.chunk_index) // remettre dans l'ordre du cours
    .map(c => c.content)
    .join('\n\n---\n\n');

  console.log(`[RAG] Contexte récupéré : ${relevantChunks.length} chunks, ${context.length} chars`);

  // ── Étape 6 : Génération ────────────────────────────────────────────────────
  const providerLabel = provider === 'groq' ? `Groq (${GROQ_MODEL})` : `Ollama (${OLLAMA_MODEL})`;
  onProgress('generating', `Génération avec ${providerLabel}…`);
  const prompt = buildPrompt(context, numQuestions, numChoices, allowMultiple, language);
  const rawText = provider === 'groq'
    ? await generateWithGroq(prompt)
    : await generateWithOllama(prompt);

  // ── Étape 7 : Validation ────────────────────────────────────────────────────
  onProgress('validating', 'Validation des questions…');
  const { questions, warnings } = parseAndValidate(rawText, numQuestions, numChoices);
  console.log(`[RAG] ${questions.length}/${numQuestions} questions valides`);

  // ── Étape 8 : Insertion DB ──────────────────────────────────────────────────
  onProgress('inserting', 'Insertion en base de données…');
  const countRes = await pool.query(
    'SELECT COALESCE(MAX(question_number), 0) AS max_num FROM questions WHERE exam_id=$1',
    [examId]
  );
  const startNumber = countRes.rows[0].max_num + 1;
  const inserted = await insertQuestions(examId, questions, startNumber);

  return {
    questions:  inserted,
    generated:  questions.length,
    inserted:   inserted.length,
    warnings,
    stats: {
      contextChunks:  relevantChunks.length,
      totalChunks:    existingChunks || 0,
      pages:          pages || 1,
      textLength:     fullText?.length || 0,
      provider,
    },
  };
}

/**
 * Vérifie qu'Ollama est disponible et que les modèles sont chargés.
 * Télécharge les modèles manquants automatiquement.
 */
async function ensureModels() {
  try {
    // Vérifier les modèles disponibles
    const { data } = await axios.get(`${OLLAMA_BASE_URL}/api/tags`, { timeout: 5000 });
    const available = (data.models || []).map(m => m.name.split(':')[0]);

    const needed = [OLLAMA_MODEL, OLLAMA_EMBED_MODEL];
    for (const model of needed) {
      if (!available.includes(model)) {
        console.log(`[RAG] Téléchargement du modèle ${model}…`);
        await axios.post(`${OLLAMA_BASE_URL}/api/pull`, { name: model, stream: false }, { timeout: 600000 });
        console.log(`[RAG] Modèle ${model} téléchargé`);
      } else {
        console.log(`[RAG] Modèle ${model} déjà disponible`);
      }
    }
    return { ready: true, models: needed };
  } catch (err) {
    return { ready: false, error: err.message };
  }
}

module.exports = {
  generateQuestionsRAG,
  ensureModels,
  ensureGroq: () => ({
    ready:    !!GROQ_API_KEY,
    model:    GROQ_MODEL,
    apiKeySet: !!GROQ_API_KEY,
  }),
  extractText,
  chunkText,
  getEmbeddingsBatch,
  storeChunks,
};
