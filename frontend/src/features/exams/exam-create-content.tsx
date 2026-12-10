'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Card,
  Form,
  Input,
  Select,
  Segmented,
  Checkbox,
  InputNumber,
  Button,
  Tabs,
  Typography,
  Space,
  Row,
  Col,
  Tooltip,
} from 'antd';
import {
  ArrowLeftOutlined,
  FileAddOutlined,
  ExperimentOutlined,
  InfoCircleOutlined,
  ControlOutlined,
  EyeOutlined,
  CheckOutlined,
} from '@ant-design/icons';
import { toast } from 'sonner';
import { examApi } from '@/libs/api/evalia-api';
import type { ExamInput } from './types';

const MIN_VERTICAL_MARGIN_MM = 15;
const MIN_HORIZONTAL_MARGIN_MM = 10;

const ARABIC_LETTERS = [
  'ا',
  'ب',
  'ت',
  'ث',
  'ج',
  'ح',
  'خ',
  'د',
  'ذ',
  'ر',
  'ز',
  'س',
  'ش',
  'ص',
  'ض',
  'ط',
  'ظ',
  'ع',
  'غ',
  'ف',
  'ق',
  'ك',
  'ل',
  'م',
  'ن',
  'ه',
  'و',
  'ي',
  'ء',
  'ة',
  'ى',
];

export function ExamCreateContent() {
  const router = useRouter();
  const [form] = Form.useForm<ExamInput>();
  const [submitting, setSubmitting] = useState(false);
  const [activeTab, setActiveTab] = useState('general');

  // Live preview watched values
  const [watchedValues, setWatchedValues] = useState<Partial<ExamInput>>({
    title: 'Examen Final — Agronomie & Sciences du Sol',
    subject_name: 'Sciences Agronomiques',
    language: 'fr',
    exam_date: new Date().toISOString().substring(0, 10),
    duration_minutes: 60,
    show_controllers_box: true,
    page_margin_top_mm: 20,
    page_margin_bottom_mm: 20,
    page_margin_left_mm: 15,
    page_margin_right_mm: 15,
  });

  const [activeFieldForArabic, setActiveFieldForArabic] = useState<
    string | null
  >(null);

  const durationOptions = [
    { value: 30, label: '30 minutes' },
    { value: 45, label: '45 minutes' },
    { value: 60, label: '1 heure' },
    { value: 90, label: '1 heure 30' },
    { value: 120, label: '2 heures' },
    { value: 180, label: '3 heures' },
    { value: 240, label: '4 heures' },
  ];

  const handleValuesChange = (_: any, allValues: ExamInput) => {
    setWatchedValues({ ...watchedValues, ...allValues });
  };

  const fillTestData = () => {
    const testData: ExamInput = {
      title: 'Contrôle Continu — Productions Végétales & Écologie',
      subject_name: 'Agronomie Appliquée',
      language: 'fr',
      exam_date: new Date(Date.now() + 86400000 * 7)
        .toISOString()
        .substring(0, 10),
      duration_minutes: 90,
      show_controllers_box: true,
      page_margin_top_mm: 20,
      page_margin_bottom_mm: 20,
      page_margin_left_mm: 15,
      page_margin_right_mm: 15,
    };
    form.setFieldsValue(testData);
    setWatchedValues(testData);
    toast.info('Données de test pré-remplies.');
  };

  const insertArabicChar = (char: string) => {
    if (!activeFieldForArabic) return;
    const currentVal = form.getFieldValue(activeFieldForArabic as any) || '';
    const newVal = currentVal + char;
    form.setFieldValue(activeFieldForArabic as any, newVal);
    setWatchedValues((prev) => ({ ...prev, [activeFieldForArabic]: newVal }));
  };

  const handleSubmit = async (values: ExamInput) => {
    setSubmitting(true);
    try {
      const res = await examApi.create(values);
      toast.success('Examen créé avec succès !');
      router.push(`/exams/${res.id || ''}`);
    } catch (err: any) {
      toast.error(err?.message || "Erreur lors de la création de l'examen");
    } finally {
      setSubmitting(false);
    }
  };

  const isArabic = watchedValues.language === 'ar';

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <Link
          href="/exams"
          className="mb-2 inline-flex items-center gap-1.5 text-xs text-slate-500 hover:text-emerald-600"
        >
          <ArrowLeftOutlined />
          <span>Retour aux examens</span>
        </Link>
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-600 font-bold text-white">
            <FileAddOutlined className="text-xl" />
          </div>
          <div>
            <Typography.Title
              level={4}
              className="!mb-0 text-slate-800 dark:text-slate-100"
            >
              Créer un nouvel examen
            </Typography.Title>
            <Typography.Text type="secondary" className="text-xs">
              Configurez les paramètres du sujet, la langue et la mise en
              page.
            </Typography.Text>
          </div>
        </div>
      </div>

      <Row gutter={[24, 24]}>
        {/* Left Form Column */}
        <Col xs={24} lg={14}>
          <Card className="border-slate-200 shadow-xs dark:border-slate-800">
            <div className="mb-4 flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
              <div>
                <span className="text-xs font-semibold tracking-wider text-emerald-600 uppercase">
                  Paramètres de l'examen
                </span>
                <div className="text-xs text-slate-400">
                  Tous les champs sont requis
                </div>
              </div>
              <Tooltip title="Pré-remplir avec des données d'exemple">
                <Button
                  size="small"
                  icon={<ExperimentOutlined />}
                  onClick={fillTestData}
                >
                  Exemple
                </Button>
              </Tooltip>
            </div>

            <Form
              form={form}
              layout="vertical"
              initialValues={watchedValues}
              onValuesChange={handleValuesChange}
              onFinish={handleSubmit}
            >
              <Tabs
                activeKey={activeTab}
                onChange={setActiveTab}
                items={[
                  {
                    key: 'general',
                    label: (
                      <span>
                        <InfoCircleOutlined className="mr-1.5" />
                        Général
                      </span>
                    ),
                    children: (
                      <div className="space-y-3 pt-2">
                        <Form.Item
                          name="title"
                          label="Titre de l'épreuve"
                          rules={[
                            {
                              required: true,
                              message: 'Le titre est obligatoire',
                            },
                          ]}
                        >
                          <Input
                            placeholder="Ex: Évaluation semestrielle — Agronomie"
                            dir={isArabic ? 'rtl' : 'ltr'}
                            onFocus={() => setActiveFieldForArabic('title')}
                          />
                        </Form.Item>

                        <Form.Item
                          name="subject_name"
                          label="Matière"
                          rules={[
                            {
                              required: true,
                              message: 'La matière est obligatoire',
                            },
                          ]}
                        >
                          <Input
                            placeholder="Ex: Sciences du Végétal"
                            dir={isArabic ? 'rtl' : 'ltr'}
                            onFocus={() =>
                              setActiveFieldForArabic('subject_name')
                            }
                          />
                        </Form.Item>

                        <Form.Item name="language" label="Langue du sujet">
                          <Segmented
                            options={[
                              { label: 'Français (LTR)', value: 'fr' },
                              { label: 'العربية (RTL)', value: 'ar' },
                            ]}
                          />
                        </Form.Item>

                        {/* Arabic virtual keyboard if Arabic is selected */}
                        {isArabic && (
                          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-700 dark:bg-slate-800/60">
                            <div className="mb-2 text-xs font-medium text-slate-600 dark:text-slate-300">
                              Clavier virtuel Arabe (cliquez pour insérer dans
                              le champ actif) :
                            </div>
                            <div className="flex flex-wrap gap-1" dir="rtl">
                              {ARABIC_LETTERS.map((ch) => (
                                <button
                                  type="button"
                                  key={ch}
                                  onClick={() => insertArabicChar(ch)}
                                  className="h-7 w-7 rounded border border-slate-200 bg-white text-sm font-semibold transition-colors hover:border-emerald-500 hover:bg-emerald-50 dark:border-slate-600 dark:bg-slate-700 dark:hover:bg-emerald-900/40"
                                >
                                  {ch}
                                </button>
                              ))}
                            </div>
                          </div>
                        )}

                        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                          <Form.Item
                            name="exam_date"
                            label="Date de l'épreuve"
                            rules={[
                              {
                                required: true,
                                message: 'La date est obligatoire',
                              },
                            ]}
                          >
                            <Input type="date" />
                          </Form.Item>

                          <Form.Item
                            name="duration_minutes"
                            label="Durée"
                            rules={[
                              {
                                required: true,
                                message: 'La durée est obligatoire',
                              },
                            ]}
                          >
                            <Select options={durationOptions} />
                          </Form.Item>
                        </div>
                      </div>
                    ),
                  },
                  {
                    key: 'layout',
                    label: (
                      <span>
                        <ControlOutlined className="mr-1.5" />
                        Mise en page de l’épreuve
                      </span>
                    ),
                    children: (
                      <div className="space-y-4 pt-2">
                        <Form.Item
                          name="show_controllers_box"
                          valuePropName="checked"
                          className="mb-2"
                        >
                          <Checkbox>
                            Afficher le cadre réservé aux contrôleurs et à
                            l'émargement
                          </Checkbox>
                        </Form.Item>

                        <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200">
                          Contraintes de mise en page requises : Marges haut/bas ≥{' '}
                          {MIN_VERTICAL_MARGIN_MM} mm, gauche/droite ≥{' '}
                          {MIN_HORIZONTAL_MARGIN_MM} mm pour garantir la
                          lisibilité des repères optiques de numérisation.
                        </div>

                        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                          <Form.Item
                            name="page_margin_top_mm"
                            label="Marge Haut (mm)"
                            rules={[
                              {
                                required: true,
                                min: MIN_VERTICAL_MARGIN_MM,
                                type: 'number',
                              },
                            ]}
                          >
                            <InputNumber
                              min={MIN_VERTICAL_MARGIN_MM}
                              className="w-full"
                            />
                          </Form.Item>
                          <Form.Item
                            name="page_margin_bottom_mm"
                            label="Marge Bas (mm)"
                            rules={[
                              {
                                required: true,
                                min: MIN_VERTICAL_MARGIN_MM,
                                type: 'number',
                              },
                            ]}
                          >
                            <InputNumber
                              min={MIN_VERTICAL_MARGIN_MM}
                              className="w-full"
                            />
                          </Form.Item>
                          <Form.Item
                            name="page_margin_left_mm"
                            label="Marge Gauche (mm)"
                            rules={[
                              {
                                required: true,
                                min: MIN_HORIZONTAL_MARGIN_MM,
                                type: 'number',
                              },
                            ]}
                          >
                            <InputNumber
                              min={MIN_HORIZONTAL_MARGIN_MM}
                              className="w-full"
                            />
                          </Form.Item>
                          <Form.Item
                            name="page_margin_right_mm"
                            label="Marge Droite (mm)"
                            rules={[
                              {
                                required: true,
                                min: MIN_HORIZONTAL_MARGIN_MM,
                                type: 'number',
                              },
                            ]}
                          >
                            <InputNumber
                              min={MIN_HORIZONTAL_MARGIN_MM}
                              className="w-full"
                            />
                          </Form.Item>
                        </div>
                      </div>
                    ),
                  },
                ]}
              />

              <div className="flex items-center justify-between border-t border-slate-100 pt-4 dark:border-slate-800">
                <Link href="/exams">
                  <Button>Annuler</Button>
                </Link>
                <Button
                  type="primary"
                  htmlType="submit"
                  loading={submitting}
                  icon={<CheckOutlined />}
                >
                  Créer l'examen
                </Button>
              </div>
            </Form>
          </Card>
        </Col>

        {/* Right Live Sheet Preview Column */}
        <Col xs={24} lg={10}>
          <Card
            className="border-slate-200 shadow-xs dark:border-slate-800"
            title={
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-300">
                <EyeOutlined className="text-emerald-600" />
                <span>Aperçu de la feuille d’examen</span>
              </div>
            }
          >
            <div className="flex items-center justify-center rounded-xl bg-slate-100 p-4 dark:bg-slate-900/60">
              {/* Simulated Sheet A4 Paper */}
              <div
                className="relative flex aspect-[1/1.414] w-full max-w-[340px] flex-col justify-between rounded-sm bg-white p-4 text-[10px] text-slate-900 shadow-md"
                dir={isArabic ? 'rtl' : 'ltr'}
              >
                {/* 4 Optical Markers at corners */}
                <div className="absolute top-2 left-2 h-3 w-3 bg-black" />
                <div className="absolute top-2 right-2 h-3 w-3 bg-black" />
                <div className="absolute bottom-2 left-2 h-3 w-3 bg-black" />
                <div className="absolute right-2 bottom-2 h-3 w-3 bg-black" />

                {/* Top Sheet Header */}
                <div className="mt-3">
                  <div className="mb-2 flex items-center justify-between border-b pb-1">
                    <span className="text-[11px] font-bold text-emerald-800">
                      EPSA AGADIR
                    </span>
                    <span className="font-mono text-[9px] text-slate-500">
                      +1/1/59+
                    </span>
                  </div>

                  <div className="mb-0.5 truncate text-center text-[11px] font-bold text-slate-900">
                    {watchedValues.title || 'Titre de l’examen'}
                  </div>
                  <div className="mb-2 truncate text-center text-[9px] text-slate-600">
                    {watchedValues.subject_name || 'Matière'} •{' '}
                    {watchedValues.duration_minutes || 60} min
                  </div>

                  {/* Student identification / Controllers box */}
                  {watchedValues.show_controllers_box && (
                    <div className="mb-3 rounded-xs border border-slate-400 bg-slate-50/50 p-1.5">
                      <div className="mb-1 flex items-center justify-between text-[8px] text-slate-600">
                        <span>
                          Nom & Prénom :
                          .............................................
                        </span>
                        <span>N° : [ 0 1 2 3 ]</span>
                      </div>
                      <div className="text-[7px] text-slate-400 italic">
                        Cadre réservé aux surveillants & code optique
                      </div>
                    </div>
                  )}

                  {/* Question placeholders */}
                  <div className="space-y-2">
                    <div className="rounded-xs border border-slate-200 p-1.5">
                      <div className="mb-1 text-[9px] font-semibold">
                        Q1. Quel est le rôle principal de la matière organique ?
                      </div>
                      <div className="grid grid-cols-2 gap-1 text-[8px] text-slate-700">
                        <div className="flex items-center gap-1">
                          <span className="inline-block h-2.5 w-2.5 border border-black" />
                          <span>Améliorer la structure</span>
                        </div>
                        <div className="flex items-center gap-1">
                          <span className="inline-block h-2.5 w-2.5 border border-black" />
                          <span>Augmenter l'évaporation</span>
                        </div>
                      </div>
                    </div>

                    <div className="rounded-xs border border-slate-200 p-1.5">
                      <div className="mb-1 text-[9px] font-semibold">
                        Q2. Définir le potentiel hydrique foliaire :
                      </div>
                      <div className="grid grid-cols-2 gap-1 text-[8px] text-slate-700">
                        <div className="flex items-center gap-1">
                          <span className="inline-block h-2.5 w-2.5 border border-black" />
                          <span>Pression de sève</span>
                        </div>
                        <div className="flex items-center gap-1">
                          <span className="inline-block h-2.5 w-2.5 border border-black" />
                          <span>Capacité de rétention</span>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Bottom Sheet Footer */}
                <div className="mb-2 border-t pt-1 text-center text-[7px] text-slate-400">
                  Ne rien écrire en dehors des cadres • Page 1/1
                </div>
              </div>
            </div>
          </Card>
        </Col>
      </Row>
    </div>
  );
}
