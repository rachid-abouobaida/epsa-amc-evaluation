'use client';

import { useMemo, useState } from 'react';
import {
  Button,
  Empty,
  Form,
  Input,
  InputNumber,
  Modal,
  Popconfirm,
  Segmented,
  Skeleton,
  Switch,
  Tooltip,
  Upload,
} from 'antd';
import {
  CheckCircleFilled,
  CheckOutlined,
  ClearOutlined,
  CloseOutlined,
  DatabaseOutlined,
  DeleteOutlined,
  EditOutlined,
  FileTextOutlined,
  InboxOutlined,
  PlusOutlined,
  QuestionCircleOutlined,
  SearchOutlined,
  ThunderboltOutlined,
  TrophyOutlined,
  UploadOutlined,
  WarningFilled,
} from '@ant-design/icons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { questionApi, aiApi } from '@/libs/api/evalia-api';

interface QuestionsPanelProps {
  examId: string | number;
  examLanguage?: string;
}

/** Hauteur disponible après l'en-tête de l'examen et sa navigation. */
const PANEL_HEIGHT = 'calc(100dvh - 210px)';

type StudioTab = 'generate' | 'resources';
type JsonImportMode = 'file' | 'text';
type AiProvider = 'ollama' | 'groq';

const ANSWER_LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

function toQuestionPayload(values: any, questionNumber: number) {
  return {
    question_number: questionNumber,
    wording: values.title,
    question_type: values.type,
    answers_layout: 'vertical',
    score_correct: Number(values.points) || 0,
    score_wrong: 0,
    score_empty: 0,
    answers: (values.answers || []).map((answer: any, index: number) => ({
      answer_letter: ANSWER_LETTERS[index] || `R${index + 1}`,
      wording: answer.text,
      is_correct: Boolean(answer.correct),
    })),
  };
}

function validateQuestionsDocument(value: unknown): { questions: any[] } {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('Le JSON doit être un objet contenant un tableau « questions ».');
  }
  const questions = (value as any).questions;
  if (!Array.isArray(questions) || questions.length === 0) {
    throw new Error('Le JSON doit contenir un tableau « questions » non vide.');
  }

  questions.forEach((question, index) => {
    const label = `Question ${index + 1}`;
    if (!question || typeof question !== 'object' || Array.isArray(question)) {
      throw new Error(`${label} doit être un objet.`);
    }
    if (!Number.isInteger(question.question_number) || question.question_number < 1) {
      throw new Error(`${label} : « question_number » doit être un entier positif.`);
    }
    if (typeof question.wording !== 'string' || !question.wording.trim()) {
      throw new Error(`${label} : « wording » est obligatoire.`);
    }
    if (!['single', 'multiple'].includes(question.question_type)) {
      throw new Error(`${label} : « question_type » doit être « single » ou « multiple ».`);
    }
    for (const field of ['score_correct', 'score_wrong', 'score_empty']) {
      if (typeof question[field] !== 'number' || !Number.isFinite(question[field])) {
        throw new Error(`${label} : « ${field} » doit être un nombre.`);
      }
    }
    if (!['vertical', 'horizontal'].includes(question.answers_layout)) {
      throw new Error(`${label} : « answers_layout » doit être « vertical » ou « horizontal ».`);
    }
    if (!Array.isArray(question.answers) || question.answers.length < 2) {
      throw new Error(`${label} : « answers » doit contenir au moins deux réponses.`);
    }
    question.answers.forEach((answer: any, answerIndex: number) => {
      if (!answer || typeof answer !== 'object' || Array.isArray(answer)) {
        throw new Error(`${label}, réponse ${answerIndex + 1} : objet invalide.`);
      }
      if (typeof answer.answer_letter !== 'string' || !answer.answer_letter.trim()) {
        throw new Error(`${label}, réponse ${answerIndex + 1} : « answer_letter » est obligatoire.`);
      }
      if (typeof answer.wording !== 'string' || !answer.wording.trim()) {
        throw new Error(`${label}, réponse ${answerIndex + 1} : « wording » est obligatoire.`);
      }
      if (typeof answer.is_correct !== 'boolean') {
        throw new Error(`${label}, réponse ${answerIndex + 1} : « is_correct » doit être booléen.`);
      }
    });
  });

  return { questions };
}

function FieldLabel({ children }: { children: React.ReactNode }) {
  return (
    <label className="mb-1 block text-[11px] font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">
      {children}
    </label>
  );
}

function Metric({
  icon,
  value,
  label,
}: {
  icon: React.ReactNode;
  value: React.ReactNode;
  label: string;
}) {
  return (
    <div className="flex items-center gap-2">
      <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600 dark:bg-emerald-950/50">
        {icon}
      </span>
      <div className="leading-tight">
        <div className="text-base font-semibold text-slate-900 tabular-nums dark:text-white">
          {value}
        </div>
        <div className="text-[11px] text-slate-500">{label}</div>
      </div>
    </div>
  );
}

export function QuestionsPanel({
  examId,
  examLanguage = 'fr',
}: QuestionsPanelProps) {
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState<StudioTab>('generate');
  const [search, setSearch] = useState('');

  // Question Modal state
  const [questionModalOpen, setQuestionModalOpen] = useState(false);
  const [editingQuestion, setEditingQuestion] = useState<any | null>(null);
  const [questionForm] = Form.useForm();

  // Import JSON Modal state
  const [jsonModalOpen, setJsonModalOpen] = useState(false);
  const [jsonText, setJsonText] = useState('');
  const [jsonFile, setJsonFile] = useState<File | null>(null);
  const [jsonImportMode, setJsonImportMode] = useState<JsonImportMode>('file');

  // RAG resource upload state
  const [ragFile, setRagFile] = useState<File | null>(null);
  const [ragText, setRagText] = useState('');
  const [indexing, setIndexing] = useState(false);

  // AI Generate QCM state
  const [aiGenerating, setAiGenerating] = useState(false);
  const [aiCount, setAiCount] = useState(5);
  const [aiChoices, setAiChoices] = useState(4);
  const [aiAllowMultiple, setAiAllowMultiple] = useState(false);
  const [aiProvider, setAiProvider] = useState<AiProvider>('groq');
  const [aiPrompt, setAiPrompt] = useState('');

  // Queries
  const { data: questions = [], isLoading: loadingQuestions } = useQuery({
    queryKey: ['questions', examId],
    queryFn: () => questionApi.list(examId),
  });

  const { data: ragStatus } = useQuery({
    queryKey: ['ragStatus', examId],
    queryFn: () => aiApi.ragStatus(examId).catch(() => null),
  });

  const { data: resources = [], refetch: refetchResources } = useQuery({
    queryKey: ['ragResources', examId],
    queryFn: () => aiApi.listResources(examId).catch(() => []),
  });

  const totalPoints = questions.reduce(
    (acc: number, q: any) =>
      acc + (Number(q.score_correct ?? q.points) || 1),
    0,
  );

  const filteredQuestions = useMemo(() => {
    const q = search.trim().toLowerCase();
    const indexed = questions.map((item: any, idx: number) => ({ item, idx }));
    if (!q) return indexed;
    return indexed.filter(({ item }: { item: any }) =>
      [
        item.title,
        item.question,
        item.wording,
        ...(item.answers || []).map((a: any) => a.text || a.wording),
      ]
        .filter(Boolean)
        .some((v: string) => String(v).toLowerCase().includes(q)),
    );
  }, [questions, search]);

  const ollamaStatus = ragStatus?.ollama;
  const groqStatus = ragStatus?.groq;
  const activeProviderUnavailable = aiProvider === 'ollama'
    ? ollamaStatus?.ready === false
    : groqStatus?.apiKeySet === false;

  // ─── Question Create / Edit ────────────────────────────────────────────────
  const handleOpenCreateQuestion = () => {
    setEditingQuestion(null);
    questionForm.resetFields();
    questionForm.setFieldsValue({
      title: '',
      type: 'single',
      points: 1,
      answers: [
        { text: '', correct: true, points: 1 },
        { text: '', correct: false, points: 0 },
        { text: '', correct: false, points: 0 },
        { text: '', correct: false, points: 0 },
      ],
    });
    setQuestionModalOpen(true);
  };

  const handleOpenEditQuestion = (q: any) => {
    setEditingQuestion(q);
    questionForm.resetFields();
    questionForm.setFieldsValue({
      title: q.title || q.question || q.wording,
      type: q.type || q.question_type || 'single',
      points: q.points ?? q.score_correct ?? 1,
      answers: (q.answers || []).map((answer: any) => ({
        text: answer.text || answer.title || answer.wording || '',
        correct: Boolean(answer.correct ?? answer.is_correct),
      })),
    });
    setQuestionModalOpen(true);
  };

  const handleFillEpsaExample = () => {
    questionForm.setFieldsValue({
      title: 'Quel est le rôle principal de la matière organique dans un sol agricole ?',
      type: 'single',
      points: 1,
      answers: [
        { text: 'Améliorer la structure du sol et contribuer à sa fertilité', correct: true, points: 1 },
        { text: 'Remplacer totalement les besoins en irrigation', correct: false, points: 0 },
        { text: 'Empêcher toute activité des micro-organismes du sol', correct: false, points: 0 },
        { text: 'Augmenter uniquement la salinité du sol', correct: false, points: 0 },
      ],
    });
  };

  const handleSaveQuestion = async () => {
    try {
      const values = await questionForm.validateFields();
      if (editingQuestion) {
        await questionApi.update(
          editingQuestion.id,
          toQuestionPayload(values, Number(editingQuestion.question_number) || 1),
        );
        toast.success('Question mise à jour');
      } else {
        const nextQuestionNumber = questions.reduce(
          (max: number, question: any) =>
            Math.max(max, Number(question.question_number) || 0),
          0,
        ) + 1;
        await questionApi.create(examId, toQuestionPayload(values, nextQuestionNumber));
        toast.success('Question ajoutée avec succès');
      }
      setQuestionModalOpen(false);
      queryClient.invalidateQueries({ queryKey: ['questions', examId] });
    } catch (err: any) {
      if (err?.errorFields) return;
      toast.error(
        err?.message || "Erreur lors de l'enregistrement de la question",
      );
    }
  };

  const handleDeleteQuestion = async (id: string | number) => {
    try {
      await questionApi.delete(id);
      toast.success('Question supprimée');
      queryClient.invalidateQueries({ queryKey: ['questions', examId] });
    } catch (err: any) {
      toast.error(err?.message || 'Erreur lors de la suppression');
    }
  };

  // ─── Import Questions from JSON ────────────────────────────────────────────
  const handleImportJson = async () => {
    try {
      const rawJson = jsonImportMode === 'file' ? await jsonFile?.text() : jsonText;
      if (!rawJson?.trim()) throw new Error('Sélectionnez un fichier JSON ou collez son contenu.');
      const payload = validateQuestionsDocument(JSON.parse(rawJson));
      await questionApi.import(examId, payload);
      toast.success('Questions importées avec succès');
      setJsonModalOpen(false);
      setJsonText('');
      setJsonFile(null);
      queryClient.invalidateQueries({ queryKey: ['questions', examId] });
    } catch (err: any) {
      toast.error(err?.message || 'Format JSON invalide');
    }
  };

  // ─── RAG Indexing ──────────────────────────────────────────────────────────
  const handleIndexResource = async () => {
    if (!ragFile && !ragText.trim()) {
      toast.error('Veuillez fournir un fichier ou du texte de cours');
      return;
    }
    setIndexing(true);
    const fd = new FormData();
    if (ragFile) fd.append('file', ragFile);
    if (ragText) fd.append('courseText', ragText);
    try {
      await aiApi.indexResource(examId, fd);
      toast.success('Ressource analysée et vectorisée avec succès !');
      setRagFile(null);
      setRagText('');
      refetchResources();
    } catch (err: any) {
      toast.error(
        err?.message || "Erreur lors de l'indexation de la ressource",
      );
    } finally {
      setIndexing(false);
    }
  };

  const handleDeleteResource = async (filename: string) => {
    try {
      await aiApi.deleteResource(examId, filename);
      toast.success('Ressource supprimée');
      refetchResources();
    } catch (err: any) {
      toast.error(err?.message || 'Erreur lors de la suppression');
    }
  };

  const handleClearChunks = async () => {
    try {
      await aiApi.clearChunks(examId);
      toast.success('Tous les segments de cours ont été supprimés');
      refetchResources();
    } catch (err: any) {
      toast.error(err?.message || 'Erreur lors de la purge');
    }
  };

  // ─── AI QCM Generator ──────────────────────────────────────────────────────
  const handleGenerateQcm = async () => {
    setAiGenerating(true);
    const fd = new FormData();
    fd.append('numQuestions', String(aiCount));
    fd.append('numChoices', String(aiChoices));
    fd.append('allowMultiple', String(aiAllowMultiple));
    fd.append('provider', aiProvider);
    fd.append('language', examLanguage);
    if (aiPrompt.trim()) fd.append('prompt', aiPrompt.trim());

    try {
      const res = await aiApi.generate(examId, fd);
      toast.success(`${res?.count || aiCount} QCM générés avec succès !`);
      queryClient.invalidateQueries({ queryKey: ['questions', examId] });
      setSearch('');
    } catch (err: any) {
      toast.error(err?.message || 'Erreur lors de la génération par IA');
    } finally {
      setAiGenerating(false);
    }
  };

  // ─── Render ────────────────────────────────────────────────────────────────
  return (
    <>
      <div
        className={`grid min-h-0 gap-3 overflow-hidden xl:grid-rows-1 xl:gap-4 ${
          activeProviderUnavailable
            ? 'grid-rows-1'
            : 'grid-rows-[minmax(0,1.15fr)_minmax(0,0.85fr)] xl:grid-cols-[minmax(0,1fr)_340px]'
        }`}
        style={{ height: PANEL_HEIGHT }}
      >
        {/* ═══ Banque de questions ══════════════════════════════════════ */}
        <section className="flex min-h-0 flex-col overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-sm transition-shadow duration-200 hover:shadow-md dark:border-slate-800 dark:bg-slate-900">
          {/* En-tête : métriques + actions primaires */}
          <header className="flex shrink-0 flex-wrap items-center gap-x-5 gap-y-2 border-b border-slate-100 bg-gradient-to-r from-white to-slate-50/70 px-4 py-2.5 dark:border-slate-800 dark:from-slate-900 dark:to-slate-900">
            <Metric
              icon={<QuestionCircleOutlined />}
              value={questions.length}
              label="questions"
            />
            <Metric
              icon={<TrophyOutlined />}
              value={totalPoints}
              label="points au barème"
            />
            <div className="flex-1" />
            <Tooltip title="Importer des questions au format JSON">
              <Button
                icon={<FileTextOutlined />}
                onClick={() => setJsonModalOpen(true)}
              >
                JSON
              </Button>
            </Tooltip>
            <Button
              className="transition-transform duration-200 hover:-translate-y-0.5"
              type="primary"
              icon={<PlusOutlined />}
              onClick={handleOpenCreateQuestion}
            >
              Nouvelle question
            </Button>
          </header>

          {/* Recherche */}
          {questions.length > 0 && (
            <div className="flex shrink-0 items-center gap-2 border-b border-slate-100 bg-slate-50/50 px-3 py-1.5 dark:border-slate-800 dark:bg-slate-950/30">
              <Input
                allowClear
                variant="borderless"
                prefix={<SearchOutlined className="text-slate-400" />}
                placeholder="Rechercher dans les énoncés et réponses…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                aria-label="Rechercher une question"
              />
              {search && (
                <span className="shrink-0 text-xs text-slate-400 tabular-nums">
                  {filteredQuestions.length} / {questions.length}
                </span>
              )}
            </div>
          )}

          {/* Liste à défilement interne */}
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 py-2.5">
            {loadingQuestions ? (
              <div className="space-y-3">
                {[0, 1, 2].map((i) => (
                  <Skeleton key={i} active paragraph={{ rows: 2 }} />
                ))}
              </div>
            ) : questions.length === 0 ? (
              <div className="flex h-full flex-col items-center justify-center text-center">
                <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-50 text-2xl text-emerald-600 dark:bg-emerald-950/50">
                  <QuestionCircleOutlined />
                </div>
                <div className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                  Aucune question pour le moment
                </div>
                <div className="mt-1 mb-4 max-w-xs text-xs text-slate-500">
                  Rédigez votre première question, importez un JSON ou laissez
                  le Studio IA les générer à partir de vos cours.
                </div>
                <Button
                  type="primary"
                  icon={<PlusOutlined />}
                  onClick={handleOpenCreateQuestion}
                >
                  Créer une question
                </Button>
              </div>
            ) : filteredQuestions.length === 0 ? (
              <Empty
                image={Empty.PRESENTED_IMAGE_SIMPLE}
                description="Aucune question ne correspond"
                className="mt-10"
              />
            ) : (
              <ol className="m-0 list-none space-y-2 p-0">
                {filteredQuestions.map(
                  ({ item: q, idx }: { item: any; idx: number }) => (
                    <li
                      key={q.id || idx}
                    className="group relative rounded-xl border border-slate-200/80 bg-white px-3 py-2 transition-all duration-200 hover:-translate-y-px hover:border-emerald-300 hover:shadow-sm dark:border-slate-800 dark:bg-slate-900 dark:hover:border-emerald-800"
                    >
                      <div className="flex items-start gap-3">
                        <span className="mt-0.5 flex h-6 min-w-6 shrink-0 items-center justify-center rounded-md bg-slate-100 px-1 text-[11px] font-semibold text-slate-600 tabular-nums transition-colors group-hover:bg-emerald-600 group-hover:text-white dark:bg-slate-800 dark:text-slate-300">
                          {q.question_number ?? idx + 1}
                        </span>

                        <div className="min-w-0 flex-1">
                          <button
                            type="button"
                            onClick={() => handleOpenEditQuestion(q)}
                            className="block w-full cursor-pointer border-0 bg-transparent p-0 text-left text-sm leading-snug font-medium text-slate-800 hover:text-emerald-700 dark:text-slate-100 dark:hover:text-emerald-400"
                          >
                            {q.title || q.question || q.wording}
                          </button>

                          <div className="mt-2 flex flex-wrap gap-1.5">
                            {(q.answers || []).map(
                              (ans: any, ansIdx: number) => (
                                <span
                                  key={ansIdx}
                                  title={ans.text || ans.title || ans.wording}
                                  className={`inline-flex max-w-[260px] items-center gap-1 truncate rounded-md px-2 py-0.5 text-[11px] ${
                                    ans.correct || ans.is_correct
                                      ? 'bg-emerald-50 font-medium text-emerald-700 ring-1 ring-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:ring-emerald-900'
                                      : 'bg-slate-50 text-slate-500 dark:bg-slate-800/60 dark:text-slate-400'
                                  }`}
                                >
                                  {(ans.correct || ans.is_correct) && (
                                    <CheckCircleFilled className="shrink-0 text-[10px]" />
                                  )}
                                  <span className="truncate">
                                    {ans.text || ans.title || ans.wording}
                                  </span>
                                </span>
                              ),
                            )}
                          </div>
                        </div>

                        <div className="flex shrink-0 items-center gap-1.5">
                          <span
                            className={`rounded px-1.5 py-0.5 text-[10px] font-semibold tracking-wide uppercase ${
                              (q.type || q.question_type) === 'multiple'
                                ? 'bg-sky-50 text-sky-700 dark:bg-sky-950/40 dark:text-sky-300'
                                : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                            }`}
                          >
                            {(q.type || q.question_type) === 'multiple' ? 'Multiple' : 'Unique'}
                          </span>
                          <span className="rounded bg-amber-50 px-1.5 py-0.5 text-[11px] font-semibold text-amber-700 tabular-nums dark:bg-amber-950/40 dark:text-amber-300">
                            {q.points ?? q.score_correct ?? 1} pt
                          </span>
                          <div className="flex items-center opacity-0 transition-opacity duration-150 group-focus-within:opacity-100 group-hover:opacity-100">
                            <Button
                              type="text"
                              size="small"
                              aria-label="Modifier"
                              icon={<EditOutlined />}
                              onClick={() => handleOpenEditQuestion(q)}
                            />
                            <Popconfirm
                              title="Supprimer cette question ?"
                              okText="Supprimer"
                              cancelText="Annuler"
                              okButtonProps={{ danger: true }}
                              onConfirm={() => handleDeleteQuestion(q.id)}
                            >
                              <Button
                                type="text"
                                danger
                                size="small"
                                aria-label="Supprimer"
                                icon={<DeleteOutlined />}
                              />
                            </Popconfirm>
                          </div>
                        </div>
                      </div>
                    </li>
                  ),
                )}
              </ol>
            )}
          </div>
        </section>

        {!activeProviderUnavailable ? (
          /* ═══ Studio IA ═════════════════════════════════════════════════ */
        <aside className="flex min-h-0 flex-col overflow-hidden rounded-2xl border border-slate-200/80 bg-gradient-to-b from-slate-50 to-white shadow-sm transition-shadow duration-200 hover:shadow-md dark:border-slate-800 dark:from-slate-900 dark:to-slate-950">
          <div className="shrink-0 px-4 pt-3">
            <div className="mb-3 flex items-center gap-2">
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-gradient-to-br from-amber-400 to-orange-500 text-white shadow-sm">
                <ThunderboltOutlined />
              </span>
              <h3 className="m-0 text-sm font-semibold text-slate-800 dark:text-slate-100">
                Studio IA
              </h3>
              <span
                className={`ml-auto inline-flex items-center gap-1.5 text-[11px] ${
                  activeProviderUnavailable ? 'text-amber-600' : 'text-emerald-600'
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    activeProviderUnavailable
                      ? 'bg-amber-500'
                      : 'animate-pulse bg-emerald-500'
                  }`}
                />
                {activeProviderUnavailable ? 'Indisponible' : 'Prêt'}
              </span>
            </div>

            {activeProviderUnavailable && (
              <div className="mb-3 flex gap-2 rounded-lg bg-amber-50 p-2.5 text-[11px] leading-snug text-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
                <WarningFilled className="mt-0.5 shrink-0" />
                <span>
                  {aiProvider === 'ollama'
                    ? ollamaStatus?.error || 'Ollama est hors ligne.'
                    : 'Clé API Groq non configurée. Configurez GROQ_API_KEY côté serveur.'}
                </span>
              </div>
            )}

            <Segmented
              block
              value={activeTab}
              onChange={(v) => setActiveTab(v as StudioTab)}
              options={[
                {
                  value: 'generate',
                  label: 'Générer',
                  icon: <ThunderboltOutlined />,
                },
                {
                  value: 'resources',
                  label: `Cours (${resources.length})`,
                  icon: <DatabaseOutlined />,
                },
              ]}
            />
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-3">
            {activeTab === 'generate' ? (
              <div className="flex h-full flex-col gap-3">
                <div>
                  <FieldLabel>Fournisseur IA</FieldLabel>
                  <Segmented
                    block
                    value={aiProvider}
                    onChange={(v) => setAiProvider(v as AiProvider)}
                    options={[
                      {
                        value: 'ollama',
                        label: `Ollama local · ${ollamaStatus?.ready ? 'prêt' : 'hors ligne'}`,
                      },
                      {
                        value: 'groq',
                        label: `Groq cloud · ${groqStatus?.apiKeySet ? 'configuré' : 'clé manquante'}`,
                      },
                    ]}
                  />
                  <p className="mt-1 mb-0 text-[11px] text-slate-400">
                    {aiProvider === 'ollama'
                      ? 'Génération locale avec Ollama ; les données restent sur votre serveur.'
                      : 'Génération cloud avec Groq ; le contexte du cours lui est transmis.'}
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <FieldLabel>Questions</FieldLabel>
                    <InputNumber
                      min={1}
                      max={30}
                      value={aiCount}
                      onChange={(v) => setAiCount(v || 5)}
                      className="!w-full"
                    />
                  </div>
                  <div>
                    <FieldLabel>Réponses</FieldLabel>
                    <Segmented
                      block
                      value={aiChoices}
                      onChange={(v) => setAiChoices(v as number)}
                      options={[3, 4, 5]}
                    />
                  </div>
                </div>

                <div>
                  <FieldLabel>Type de réponses</FieldLabel>
                  <Segmented
                    block
                    value={aiAllowMultiple}
                    onChange={(v) => setAiAllowMultiple(v as boolean)}
                    options={[
                      { value: false, label: 'Choix unique' },
                      { value: true, label: 'Choix multiple' },
                    ]}
                  />
                </div>

                <div className="flex min-h-0 flex-1 flex-col">
                  <FieldLabel>Consignes (optionnel)</FieldLabel>
                  <Input.TextArea
                    className="!min-h-[80px] flex-1 !resize-none"
                    placeholder="Ex : se concentrer sur la photosynthèse…"
                    value={aiPrompt}
                    onChange={(e) => setAiPrompt(e.target.value)}
                  />
                </div>

                <div>
                  <Button
                    type="primary"
                    block
                    size="large"
                    icon={<ThunderboltOutlined />}
                    loading={aiGenerating}
                    onClick={handleGenerateQcm}
                  >
                    Générer {aiCount} QCM
                  </Button>
                  <p className="mt-2 mb-0 text-center text-[11px] text-slate-400">
                    Basé sur {resources.length} document(s) de cours indexé(s)
                  </p>
                </div>
              </div>
            ) : (
              <div className="flex flex-col gap-3">
                {ragFile ? (
                  <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50/60 px-3 py-2 text-xs dark:border-emerald-900 dark:bg-emerald-950/30">
                    <FileTextOutlined className="text-emerald-600" />
                    <span
                      className="flex-1 truncate font-medium"
                      title={ragFile.name}
                    >
                      {ragFile.name}
                    </span>
                    <Button
                      type="text"
                      size="small"
                      aria-label="Retirer le fichier"
                      icon={<CloseOutlined />}
                      onClick={() => setRagFile(null)}
                    />
                  </div>
                ) : (
                  <Upload.Dragger
                    accept=".pdf,.txt,.md"
                    showUploadList={false}
                    beforeUpload={(f) => {
                      setRagFile(f);
                      return false;
                    }}
                    className="[&_.ant-upload-btn]:!py-3"
                  >
                    <InboxOutlined className="text-xl text-emerald-600" />
                    <p className="mt-1 mb-0 text-xs font-medium">
                      Déposer un support de cours
                    </p>
                    <p className="m-0 text-[11px] text-slate-400">
                      PDF, TXT, MD
                    </p>
                  </Upload.Dragger>
                )}

                <Input.TextArea
                  rows={3}
                  className="!resize-none text-xs"
                  placeholder="…ou collez un extrait de cours"
                  value={ragText}
                  onChange={(e) => setRagText(e.target.value)}
                />
                <Button
                  type="primary"
                  block
                  icon={<UploadOutlined />}
                  loading={indexing}
                  disabled={!ragFile && !ragText.trim()}
                  onClick={handleIndexResource}
                >
                  Indexer la ressource
                </Button>

                <div className="mt-1 flex items-center justify-between border-t border-slate-200 pt-3 dark:border-slate-800">
                  <FieldLabel>Documents indexés</FieldLabel>
                  {resources.length > 0 && (
                    <Popconfirm
                      title="Vider tous les segments ?"
                      okText="Purger"
                      cancelText="Annuler"
                      okButtonProps={{ danger: true }}
                      onConfirm={handleClearChunks}
                    >
                      <Button
                        size="small"
                        type="text"
                        danger
                        icon={<ClearOutlined />}
                      >
                        Purger
                      </Button>
                    </Popconfirm>
                  )}
                </div>

                {resources.length === 0 ? (
                  <p className="m-0 py-3 text-center text-xs text-slate-400">
                    Aucun document indexé.
                  </p>
                ) : (
                  <ul className="m-0 list-none space-y-1.5 p-0">
                    {resources.map((res: any, idx: number) => (
                      <li
                        key={idx}
                        className="group flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs transition-colors hover:border-emerald-300 dark:border-slate-800 dark:bg-slate-900"
                      >
                        <FileTextOutlined className="text-emerald-600" />
                        <span
                          className="flex-1 truncate font-medium text-slate-700 dark:text-slate-200"
                          title={res.filename || res.name}
                        >
                          {res.filename || res.name}
                        </span>
                        <span className="text-[10px] text-slate-400 tabular-nums">
                          {res.chunks || res.count || 0} seg.
                        </span>
                        <Button
                          type="text"
                          danger
                          size="small"
                          aria-label="Supprimer la ressource"
                          icon={<DeleteOutlined />}
                          className="opacity-0 transition-opacity group-hover:opacity-100 focus:opacity-100"
                          onClick={() =>
                            handleDeleteResource(res.filename || res.name)
                          }
                        />
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>
        </aside>
        ) : null}
      </div>

      {/* Create / Edit Question Modal */}
      <Modal
        open={questionModalOpen}
        title={
          editingQuestion ? 'Modifier la question' : 'Nouvelle question QCM'
        }
        onCancel={() => setQuestionModalOpen(false)}
        onOk={handleSaveQuestion}
        okText={editingQuestion ? 'Enregistrer' : 'Ajouter'}
        cancelText="Annuler"
        width={680}
        destroyOnHidden
        styles={{ body: { maxHeight: '70vh', overflowY: 'auto' } }}
      >
        <Form form={questionForm} layout="vertical" className="mt-4">
          {!editingQuestion && (
            <div className="mb-3 flex justify-end">
              <Button icon={<FileTextOutlined />} onClick={handleFillEpsaExample}>
                Remplir avec un exemple EPSA
              </Button>
            </div>
          )}
          <Form.Item
            name="title"
            label="Énoncé de la question"
            rules={[{ required: true, message: "L'énoncé est obligatoire" }]}
          >
            <Input.TextArea
              rows={3}
              placeholder="Ex: Quel élément chimique constitue le principal nutriment azoté ?"
            />
          </Form.Item>

          <div className="grid grid-cols-2 gap-4">
            <Form.Item name="type" label="Type de question">
              <Segmented
                block
                options={[
                  { value: 'single', label: 'Choix unique' },
                  { value: 'multiple', label: 'Choix multiple' },
                ]}
              />
            </Form.Item>

            <Form.Item name="points" label="Points / Barème">
              <InputNumber min={0.5} max={20} step={0.5} className="!w-full" />
            </Form.Item>
          </div>

          <div className="mb-2 flex items-center justify-between text-xs font-semibold text-slate-700 dark:text-slate-300">
            <span>Propositions de réponses</span>
            <span className="font-normal text-slate-400">
              Activez l’interrupteur pour marquer une bonne réponse
            </span>
          </div>

          <Form.List name="answers">
            {(fields, { add, remove }) => (
              <div className="space-y-2">
                {fields.map(({ key, name, ...restField }) => (
                  <div
                    key={key}
                    className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 p-2 transition-colors focus-within:border-emerald-300 dark:border-slate-700 dark:bg-slate-800/60"
                  >
                    <Form.Item
                      {...restField}
                      name={[name, 'correct']}
                      valuePropName="checked"
                      className="!mb-0"
                    >
                      <Switch
                        checkedChildren={<CheckOutlined />}
                        unCheckedChildren="✗"
                      />
                    </Form.Item>

                    <Form.Item
                      {...restField}
                      name={[name, 'text']}
                      className="!mb-0 flex-1"
                      rules={[{ required: true, message: 'Texte requis' }]}
                    >
                      <Input placeholder="Texte de la réponse..." />
                    </Form.Item>

                    <Button
                      type="text"
                      danger
                      aria-label="Retirer la réponse"
                      icon={<DeleteOutlined />}
                      onClick={() => remove(name)}
                    />
                  </div>
                ))}

                <Button
                  type="dashed"
                  onClick={() => add({ text: '', correct: false, points: 0 })}
                  block
                  icon={<PlusOutlined />}
                >
                  Ajouter une réponse
                </Button>
              </div>
            )}
          </Form.List>
        </Form>
      </Modal>

      {/* Import JSON Modal */}
      <Modal
        open={jsonModalOpen}
        title="Importer des questions (JSON)"
        onCancel={() => {
          setJsonModalOpen(false);
          setJsonText('');
          setJsonFile(null);
        }}
        onOk={handleImportJson}
        okText="Importer"
        cancelText="Annuler"
        okButtonProps={{ disabled: jsonImportMode === 'file' ? !jsonFile : !jsonText.trim() }}
        destroyOnHidden
      >
        <div className="space-y-2 py-2">
          <Segmented
            block
            value={jsonImportMode}
            onChange={(v) => setJsonImportMode(v as JsonImportMode)}
            options={[
              { value: 'file', label: 'Fichier JSON' },
              { value: 'text', label: 'Coller le JSON' },
            ]}
          />
          <p className="m-0 text-xs text-slate-500">
            Objet contenant un tableau « questions », conforme à datajson/questions.json :
          </p>
          <pre className="m-0 overflow-x-auto rounded-lg bg-slate-900 p-3 text-[11px] text-emerald-300">
            {`{ "questions": [{ "question_number": 1, "wording": "...",
  "question_type": "single", "score_correct": 1, "score_wrong": 0,
  "score_empty": 0, "answers_layout": "vertical",
  "answers": [{ "answer_letter": "A", "wording": "...", "is_correct": true }] }] }`}
          </pre>
          {jsonImportMode === 'file' ? (
            <div className="space-y-2">
              <Upload
                accept=".json,application/json"
                maxCount={1}
                showUploadList={false}
                beforeUpload={(file) => {
                  setJsonFile(file);
                  return false;
                }}
              >
                <Button icon={<UploadOutlined />}>Choisir un fichier .json</Button>
              </Upload>
              {jsonFile && (
                <div className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2 text-xs dark:bg-slate-800">
                  <span className="truncate">{jsonFile.name}</span>
                  <Button type="text" size="small" icon={<CloseOutlined />} onClick={() => setJsonFile(null)} />
                </div>
              )}
            </div>
          ) : (
            <Input.TextArea
              rows={8}
              className="font-mono text-xs"
              placeholder="{ &quot;questions&quot;: [ ... ] }"
              value={jsonText}
              onChange={(e) => setJsonText(e.target.value)}
            />
          )}
        </div>
      </Modal>
    </>
  );
}
