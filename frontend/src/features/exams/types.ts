export interface Exam {
  id: number | string;
  title: string;
  subject_name?: string;
  teacher_name?: string;
  exam_date?: string;
  duration_minutes?: number;
  status:
    | 'draft'
    | 'initialized'
    | 'compiled'
    | 'printed'
    | 'scanned'
    | 'corrected'
    | 'exported'
    | string;
  copy_mode?: 'named' | 'anonymous' | string;
  language?: 'fr' | 'ar' | string;
  show_controllers_box?: boolean;
  page_margin_top_mm?: number;
  page_margin_bottom_mm?: number;
  page_margin_left_mm?: number;
  page_margin_right_mm?: number;
  created_at?: string;
  updated_at?: string;
}

export interface ExamInput {
  title: string;
  subject_name: string;
  language: 'fr' | 'ar';
  exam_date: string;
  duration_minutes: number;
  show_controllers_box?: boolean;
  page_margin_top_mm?: number;
  page_margin_bottom_mm?: number;
  page_margin_left_mm?: number;
  page_margin_right_mm?: number;
}
