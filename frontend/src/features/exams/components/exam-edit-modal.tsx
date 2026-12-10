'use client';

import { useEffect, useState } from 'react';
import {
  Modal,
  Form,
  Input,
  Select,
  Segmented,
  Checkbox,
  InputNumber,
  Tabs,
  Typography,
} from 'antd';
import {
  EditOutlined,
  InfoCircleOutlined,
  ControlOutlined,
} from '@ant-design/icons';
import { toast } from 'sonner';
import { examApi } from '@/libs/api/evalia-api';
import type { Exam } from '../types';

interface ExamEditModalProps {
  exam: Exam | null;
  open: boolean;
  onClose: () => void;
  onSuccess: () => void;
}

const MIN_VERTICAL_MARGIN_MM = 15;
const MIN_HORIZONTAL_MARGIN_MM = 10;

export function ExamEditModal({
  exam,
  open,
  onClose,
  onSuccess,
}: ExamEditModalProps) {
  const [form] = Form.useForm();
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (exam && open) {
      form.setFieldsValue({
        title: exam.title,
        subject_name: exam.subject_name || '',
        language: exam.language || 'fr',
        exam_date: exam.exam_date ? exam.exam_date.substring(0, 10) : '',
        duration_minutes: exam.duration_minutes || 60,
        show_controllers_box: exam.show_controllers_box ?? true,
        page_margin_top_mm: exam.page_margin_top_mm ?? 20,
        page_margin_bottom_mm: exam.page_margin_bottom_mm ?? 20,
        page_margin_left_mm: exam.page_margin_left_mm ?? 15,
        page_margin_right_mm: exam.page_margin_right_mm ?? 15,
      });
    }
  }, [exam, open, form]);

  const handleSubmit = async () => {
    try {
      const values = await form.validateFields();
      if (!exam) return;
      setSubmitting(true);
      await examApi.update(exam.id, values);
      toast.success('Examen mis à jour avec succès');
      onSuccess();
      onClose();
    } catch (err: any) {
      if (err?.errorFields) return;
      toast.error(err?.message || "Erreur lors de la mise à jour de l'examen");
    } finally {
      setSubmitting(false);
    }
  };

  const durationOptions = [
    { value: 30, label: '30 minutes' },
    { value: 45, label: '45 minutes' },
    { value: 60, label: '1 heure' },
    { value: 90, label: '1 heure 30' },
    { value: 120, label: '2 heures' },
    { value: 180, label: '3 heures' },
    { value: 240, label: '4 heures' },
  ];

  return (
    <Modal
      open={open}
      title={
        <div className="flex items-center gap-2">
          <EditOutlined className="text-emerald-600" />
          <span>Modifier l'examen</span>
        </div>
      }
      onCancel={onClose}
      onOk={handleSubmit}
      confirmLoading={submitting}
      okText="Enregistrer"
      cancelText="Annuler"
      width={700}
      destroyOnHidden
    >
      <Form form={form} layout="vertical" className="mt-4">
        <Tabs
          defaultActiveKey="general"
          items={[
            {
              key: 'general',
              label: (
                <span>
                  <InfoCircleOutlined className="mr-1.5" />
                  Informations générales
                </span>
              ),
              children: (
                <div className="space-y-3 pt-2">
                  <Form.Item
                    name="title"
                    label="Titre de l'examen"
                    rules={[
                      { required: true, message: 'Le titre est obligatoire' },
                    ]}
                  >
                    <Input placeholder="Ex: Examen Final — Agronomie Générale" />
                  </Form.Item>

                  <Form.Item name="subject_name" label="Matière">
                    <Input placeholder="Ex: Agronomie & Sciences du Sol" />
                  </Form.Item>

                  <Form.Item name="language" label="Langue du sujet">
                    <Segmented
                      options={[
                        { label: 'Français (LTR)', value: 'fr' },
                        { label: 'العربية (RTL)', value: 'ar' },
                      ]}
                    />
                  </Form.Item>

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <Form.Item name="exam_date" label="Date de l'épreuve">
                      <Input type="date" />
                    </Form.Item>
                    <Form.Item name="duration_minutes" label="Durée">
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

                  <Typography.Text
                    type="secondary"
                    className="mb-3 block text-xs"
                  >
                    Contraintes de mise en page requises : Marges haut/bas ≥{' '}
                    {MIN_VERTICAL_MARGIN_MM} mm, gauche/droite ≥{' '}
                    {MIN_HORIZONTAL_MARGIN_MM} mm pour les repères optiques.
                  </Typography.Text>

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
      </Form>
    </Modal>
  );
}
