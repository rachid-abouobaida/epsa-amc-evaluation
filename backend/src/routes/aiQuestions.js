/**
 * Routes IA / RAG — Pipeline local Ollama + pgvector
 *
 * GET    /api/exams/:id/rag/status                — statut Ollama + modèles
 * GET    /api/exams/:id/rag/resources             — liste des ressources indexées
 * POST   /api/exams/:id/rag/resources             — uploader + indexer une ressource
 * DELETE /api/exams/:id/rag/resources/:filename   — supprimer une ressource
 * DELETE /api/exams/:id/rag/chunks                — vider TOUS les chunks
 * POST   /api/exams/:id/generate-questions        — générer QCM depuis la RAG
 */

const router = require('express').Router();
const multer = require('multer');
const path   = require('path');
const fs     = require('fs');
const {
  generateQuestionsRAG,
  ensureModels,
  ensureGroq,
  extractText,
  chunkText,
  getEmbeddingsBatch,
  storeChunks,
} = require('../services/ragService');
const { pool } = require('../db');

// ─── Multer ───────────────────────────────────────────────────────────────────
const UPLOAD_DIR = process.env.UPLOAD_DIR || '/uploads';
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, UPLOAD_DIR),
  filename:    (_req, file, cb) => {
    const ext  = path.extname(file.originalname).toLowerCase();
    const safe = `${Date.now()}-${Math.random().toString(36).slice(2)}${ext}`;
    cb(null, safe);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 25 * 1024 * 1024 },
  fileFilter(_req, file, cb) {
    const allowed = ['.pdf', '.txt', '.md'];
    const ext = path.extname(file.originalname).toLowerCase();
    if (allowed.includes(ext)) return cb(null, true);
    cb(new Error(`Format non supporté : ${ext}. Formats acceptés : PDF, TXT, MD`));
  },
});

// ── GET /api/exams/:id/rag/status ─────────────────────────────────────────────
router.get('/:id/rag/status', async (req, res) => {
  try {
    const [ollama, groq, r] = await Promise.all([
      ensureModels(),
      Promise.resolve(ensureGroq()),
      pool.query('SELECT COUNT(*) AS count FROM course_chunks WHERE exam_id=$1', [req.params.id]),
    ]);
    res.json({
      ollama,
      groq,
      chunks: parseInt(r.rows[0].count, 10),
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── GET /api/exams/:id/rag/resources ─────────────────────────────────────────
// Retourne la liste des ressources indexées (une ligne par fichier)
router.get('/:id/rag/resources', async (req, res) => {
  try {
    const r = await pool.query(
      `SELECT
         filename,
         COUNT(*)::int           AS chunk_count,
         MIN(created_at)         AS indexed_at
       FROM course_chunks
       WHERE exam_id = $1
       GROUP BY filename
       ORDER BY MIN(created_at) DESC`,
      [req.params.id]
    );
    res.json(r.rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── POST /api/exams/:id/rag/resources ─────────────────────────────────────────
// Uploader + extraire + chunker + embeddings + stocker dans pgvector
router.post('/:id/rag/resources', upload.single('file'), async (req, res) => {
  const examId = parseInt(req.params.id, 10);
  const filePath = req.file?.path || null;

  try {
    const examCheck = await pool.query('SELECT id FROM exams WHERE id=$1', [examId]);
    if (!examCheck.rows.length) return res.status(404).json({ error: `Examen #${examId} introuvable` });

    if (!filePath && !req.body.courseText?.trim()) {
      return res.status(400).json({ error: 'Fournissez un fichier ou du texte brut.' });
    }

    let text, filename, pages;
    if (filePath) {
      const extracted = await extractText(filePath);
      text     = extracted.text;
      pages    = extracted.pages;
      filename = req.file.originalname;
    } else {
      text     = req.body.courseText.trim();
      filename = `texte-${Date.now()}.txt`;
      pages    = 1;
    }

    // Chunking
    const chunks = chunkText(text);
    if (chunks.length === 0) throw new Error('Aucun contenu textuel trouvé.');

    // Embeddings (séquentiel pour ne pas saturer Ollama)
    const embeddings = await getEmbeddingsBatch(chunks);

    // Stockage pgvector (remplace l'ancien si même filename + exam_id)
    await storeChunks(examId, filename, chunks, embeddings);

    // Nettoyage
    if (filePath && fs.existsSync(filePath)) fs.unlinkSync(filePath);

    res.status(201).json({
      success:    true,
      filename,
      chunks:     chunks.length,
      pages:      pages || 1,
      characters: text.length,
    });
  } catch (err) {
    if (filePath && fs.existsSync(filePath)) fs.unlinkSync(filePath);
    console.error('[RAG/index] Erreur:', err.message);
    let msg = err.message;
    if (msg.includes('ECONNREFUSED')) msg = "Ollama n'est pas encore prêt. Réessayez dans quelques secondes.";
    res.status(500).json({ error: msg });
  }
});

// ── DELETE /api/exams/:id/rag/resources/:filename ────────────────────────────
router.delete('/:id/rag/resources/:filename', async (req, res) => {
  try {
    const result = await pool.query(
      'DELETE FROM course_chunks WHERE exam_id=$1 AND filename=$2 RETURNING id',
      [req.params.id, req.params.filename]
    );
    res.json({ deleted: result.rowCount });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── DELETE /api/exams/:id/rag/chunks ──────────────────────────────────────────
router.delete('/:id/rag/chunks', async (req, res) => {
  try {
    const result = await pool.query(
      'DELETE FROM course_chunks WHERE exam_id=$1 RETURNING id',
      [req.params.id]
    );
    res.json({ deleted: result.rowCount });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── POST /api/exams/:id/generate-questions ────────────────────────────────────
router.post('/:id/generate-questions', upload.single('file'), async (req, res) => {
  const examId = parseInt(req.params.id, 10);
  const uploadedFilePath = req.file?.path || null;

  try {
    const examCheck = await pool.query('SELECT id FROM exams WHERE id=$1', [examId]);
    if (!examCheck.rows.length) return res.status(404).json({ error: `Examen #${examId} introuvable` });

    // Vérifier qu'il y a des chunks dans la RAG
    const chunkCount = await pool.query(
      'SELECT COUNT(*) AS count FROM course_chunks WHERE exam_id=$1',
      [examId]
    );
    const hasChunks = parseInt(chunkCount.rows[0].count, 10) > 0;

    const numQuestions  = Math.min(30, Math.max(1, parseInt(req.body.numQuestions, 10) || 5));
    const numChoices    = Math.min(8,  Math.max(2, parseInt(req.body.numChoices,   10) || 4));
    const allowMultiple = req.body.allowMultiple === 'true';
    const courseText    = req.body.courseText || '';
    const origFilename  = req.file?.originalname || 'texte_colle.txt';
    const provider      = ['ollama', 'groq'].includes(req.body.provider) ? req.body.provider : 'ollama';
    const language      = ['fr', 'ar'].includes(req.body.language) ? req.body.language : 'fr';

    // Si pas de chunks ET pas de fichier fourni → erreur
    if (!hasChunks && !uploadedFilePath && !courseText.trim()) {
      return res.status(400).json({
        error: 'Aucune ressource indexée. Ajoutez d\'abord des ressources dans l\'onglet "Ressources RAG".',
      });
    }

    const result = await generateQuestionsRAG({
      examId,
      filePath:     uploadedFilePath || null,
      courseText:   courseText || undefined,
      numQuestions,
      numChoices,
      allowMultiple,
      provider,
      language,
      filename:     origFilename,
      onProgress:   (step, msg) => console.log(`[RAG/${examId}] [${step}] ${msg}`),
    });

    if (uploadedFilePath && fs.existsSync(uploadedFilePath)) fs.unlinkSync(uploadedFilePath);

    res.status(201).json({
      success:   true,
      generated: result.generated,
      inserted:  result.inserted,
      questions: result.questions,
      warnings:  result.warnings.length ? result.warnings : undefined,
      stats:     result.stats,
    });
  } catch (err) {
    if (uploadedFilePath && fs.existsSync(uploadedFilePath)) fs.unlinkSync(uploadedFilePath);
    console.error('[RAG Route] Erreur:', err.message);
    let msg = err.message;
    if (msg.includes('ECONNREFUSED') || msg.includes('connect')) {
      msg = "Ollama n'est pas encore prêt. Patientez quelques secondes et réessayez.";
    }
    res.status(500).json({ error: msg });
  }
});

module.exports = router;
