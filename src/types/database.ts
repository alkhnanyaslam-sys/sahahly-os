export type SubscriptionStatus = "trial" | "active" | "expired";
export type AssistantRole = "admin" | "grader" | "receptionist";
export type AssessmentType = "homework" | "quiz" | "mock_exam";
export type SubmissionStatus =
  | "pending_ai"
  | "needs_review"
  | "approved"
  | "sent_to_parent";
export type AttendanceStatus = "present" | "absent" | "late" | "makeup_session";
export type PaymentStatus = "paid" | "partial" | "unpaid";
export type WhatsAppMessageType =
  | "grade_report"
  | "attendance_alert"
  | "payment_reminder";
// handoff: المدرس فتح واتساب برسالة جاهزة وبعتها بنفسه. الموقع ما بيبعتش.
export type WhatsAppStatus = "queued" | "sent" | "failed" | "handoff";

/** [ymin, xmin, ymax, xmax] بقيم من 0 إلى 1000 (صيغة Gemini) */
export type BoundingBox = [number, number, number, number];

export interface AiRubricQuestion {
  question_number: number;
  topic_tag: string;
  max_mark: number;
  model_answer: string;
  marking_notes?: string;
}

export interface AiRubric {
  questions: AiRubricQuestion[];
}

export interface Teacher {
  id: string;
  name: string;
  subject: string;
  phone: string;
  subscription_status: SubscriptionStatus;
  is_suspended?: boolean;
  trial_ends_at?: string | null;
  created_at: string;
}

export interface Assistant {
  id: string;
  teacher_id: string;
  name: string;
  email: string;
  role: AssistantRole;
  created_at: string;
  /** حساب auth المربوط صراحة، إن وُجد؛ الربط بالإيميل لا يتجاوزه. */
  user_id: string | null;
}

export interface Group {
  id: string;
  teacher_id: string;
  name: string;
  grade_level: string;
  schedule_info: string | null;
  created_at: string;
}

export interface Student {
  id: string;
  teacher_id: string;
  group_id: string | null;
  student_code: string;
  name: string;
  student_phone: string | null;
  parent_phone: string;
  is_active: boolean;
  created_at: string;
}

export interface StudentMistake {
  id: string;
  user_id: string;
  subject: string;
  topic: string | null;
  question: string;
  options: unknown;
  correct_index: number | null;
  format?: string;
  model_answer?: string;
  scoring_points?: string[];
  /** حالة الإجابة في البنك وقت ما الطالب جاوب. null = مش معروفة. */
  answer_status?: string | null;
  explanation: string;
  times_wrong: number;
  times_right: number;
  last_wrong_at: string;
  last_seen_at: string;
  question_hash: string;
  created_at: string;
}

export interface Subject {
  id: string;
  language: string;
  is_active: boolean;
}

export interface EducationGrade {
  id: string;
  stage_id: string;
  has_tracks: boolean;
}

export interface EducationTrack {
  id: string;
  grade_id: string;
}

export interface StudentProfile {
  user_id: string;
  full_name: string;
  age: number;
  study_language: string;
  subject_id: string;
  whatsapp: string;
  country: string;
  system_id: string | null;
  stage_id: string | null;
  grade_id: string | null;
  track_id: string | null;
}

export type QuizSessionStatus =
  | "generating"
  | "ready"
  | "in_progress"
  | "submitted"
  | "expired"
  | "failed";

export interface QuizQuestion {
  id: number;
  question: string;
  options: string[];
}

export interface QuizAnswerKeyItem {
  id: number;
  /** mcq أو إجابة مكتوبة (short_answer / long_answer / essay). */
  format?: string;
  /** null للسؤال المكتوب: يُقيَّم على نموذج الإجابة ونقاطه، لا على خيار. */
  correct_index: number | null;
  explanation: string;
  model_answer?: string;
  scoring_points?: string[];
}

export interface QuizSession {
  id: string;
  user_id: string;
  subject: string;
  topic: string | null;
  language: string;
  difficulty: "easy" | "medium" | "hard" | "expert";
  num_questions: number;
  /** null = كويز من غير وقت. */
  time_limit_minutes: number | null;
  status: QuizSessionStatus;
  questions: QuizQuestion[];
  answers: Record<string, number | string> | null;
  score: number | null;
  source: "ai" | "mistakes" | "bank";
  started_at: string | null;
  finished_at: string | null;
  created_at: string;
}

export interface QuizAnswerKey {
  id: string;
  session_id: string;
  answer_key: QuizAnswerKeyItem[];
  created_at: string;
}

export interface Assessment {
  id: string;
  teacher_id: string;
  group_id: string | null;
  title: string;
  type: AssessmentType;
  total_marks: number;
  mark_scheme_url: string | null;
  ai_rubric: AiRubric | null;
  deadline: string | null;
  created_at: string;
}

export interface AssessmentQuestion {
  id: string;
  assessment_id: string;
  position: number;
  prompt: string;
  options: string[];
  correct_index: number | null;
  points: number;
  question_type: "mcq" | "essay";
  created_at: string;
}

export interface AssessmentAttempt {
  id: string;
  assessment_id: string;
  student_id: string;
  answers: Record<string, number>;
  essay_answers: Record<string, string>;
  essay_scores: Record<string, number>;
  mcq_score: number | null;
  justify_text: string | null;
  score: number;
  max_score: number;
  status: "submitted" | "approved";
  teacher_note: string | null;
  submitted_at: string;
  approved_at: string | null;
}

export interface Submission {
  id: string;
  assessment_id: string;
  student_id: string;
  raw_files_urls: string[];
  graded_pdf_url: string | null;
  status: SubmissionStatus;
  ai_score: number | null;
  final_score: number | null;
  ai_feedback_summary: string | null;
  reviewed_by: string | null;
  submitted_at: string;
  approved_at: string | null;
}

export interface QuestionGrade {
  id: string;
  submission_id: string;
  question_number: number;
  topic_tag: string | null;
  max_mark: number;
  awarded_mark: number;
  is_correct: boolean;
  ai_comment: string | null;
  bounding_box: BoundingBox | null;
  page_index?: number | null;
}

export interface Attendance {
  id: string;
  teacher_id: string;
  student_id: string;
  group_id: string | null;
  session_date: string;
  status: AttendanceStatus;
  scanned_at: string;
}

export interface Payment {
  id: string;
  teacher_id: string;
  student_id: string;
  month: string;
  amount: number;
  status: PaymentStatus;
  paid_at: string | null;
}

export interface WhatsAppLog {
  id: string;
  teacher_id: string;
  student_id: string | null;
  recipient_phone: string;
  message_type: WhatsAppMessageType;
  payload: Record<string, unknown>;
  status: WhatsAppStatus;
  sent_at: string | null;
}

type TableDef<Row, Required extends keyof Row = never> = {
  Row: Row & Record<string, unknown>;
  Insert: (Pick<Row, Required> & Partial<Omit<Row, Required>>) & Record<string, unknown>;
  Update: Partial<Row> & Record<string, unknown>;
  Relationships: [];
};

export interface Notification {
  id?: string;
  teacher_id: string;
  title: string;
  body: string;
  audience: "all" | "group";
  group_id?: string | null;
  created_at?: string;
}

export interface NotificationRead {
  notification_id: string;
  user_id: string;
  read_at?: string;
}

export interface StudentExamDate {
  user_id: string;
  subject: string;
  exam_on: string;
  created_at?: string;
}

export interface StudentMaterial {
  id?: string;
  user_id: string;
  storage_path: string;
  text_path?: string | null;
  file_name: string;
  byte_size: number;
  page_count?: number | null;
  extracted_text?: string | null;
  text_truncated?: boolean;
  text_state?: string;
  summary?: string | null;
  created_at?: string;
}

export interface StudentSummary {
  id?: string;
  user_id: string;
  subject: string;
  topic?: string | null;
  kind: "quick" | "simple" | "detailed";
  source_kind: "material" | "topic" | "text" | "bank";
  source_material_id?: string | null;
  source_label: string;
  content: Record<string, unknown>;
  verified_quotes?: number;
  dropped_quotes?: number;
  source_short?: boolean;
  created_at?: string;
}

export interface TeacherSummary {
  id?: string;
  teacher_id: string;
  subject: string;
  topic: string;
  kind: "advanced";
  source_kind: "file" | "text" | "topic" | "bank";
  source_label: string;
  content: Record<string, unknown>;
  verified_quotes?: number;
  dropped_quotes?: number;
  source_short?: boolean;
  created_at?: string;
}

export interface Database {
  public: {
    Tables: {
      teachers: TableDef<Teacher, "name" | "subject" | "phone">;
      assistants: TableDef<Assistant, "teacher_id" | "name" | "email" | "role">;
      groups: TableDef<Group, "teacher_id" | "name" | "grade_level">;
      students: TableDef<
        Student,
        "teacher_id" | "student_code" | "name" | "parent_phone"
      >;
      subjects: TableDef<Subject, "language">;
      education_grades: TableDef<EducationGrade>;
      education_tracks: TableDef<EducationTrack>;
      student_exam_dates: TableDef<StudentExamDate, "user_id" | "subject" | "exam_on">;
      student_materials: TableDef<StudentMaterial, "user_id" | "storage_path" | "file_name" | "byte_size">;
      student_summaries: TableDef<
        StudentSummary,
        "user_id" | "subject" | "kind" | "source_kind" | "source_label" | "content"
      >;
      teacher_summaries: TableDef<
        TeacherSummary,
        "teacher_id" | "subject" | "topic" | "source_kind" | "source_label" | "content"
      >;
      student_mistakes: TableDef<StudentMistake, "user_id" | "subject" | "question" | "options" | "correct_index" | "question_hash">;
      student_profiles: TableDef<
        StudentProfile,
        | "user_id"
        | "full_name"
        | "age"
        | "study_language"
        | "subject_id"
        | "whatsapp"
        | "country"
      >;
      quiz_sessions: TableDef<
        QuizSession,
        | "user_id"
        | "subject"
        | "language"
        | "difficulty"
        | "num_questions"
        | "time_limit_minutes"
      >;
      quiz_answer_keys: TableDef<QuizAnswerKey, "session_id" | "answer_key">;
      assessments: TableDef<
        Assessment,
        "teacher_id" | "title" | "type" | "total_marks"
      >;
      assessment_questions: TableDef<
        AssessmentQuestion,
        "assessment_id" | "position" | "prompt" | "options" | "correct_index"
      >;
      assessment_attempts: TableDef<
        AssessmentAttempt,
        "assessment_id" | "student_id" | "answers"
      >;
      submissions: TableDef<Submission, "assessment_id" | "student_id">;
      question_grades: TableDef<
        QuestionGrade,
        | "submission_id"
        | "question_number"
        | "max_mark"
        | "awarded_mark"
        | "is_correct"
      >;
      attendance: TableDef<
        Attendance,
        "teacher_id" | "student_id" | "session_date" | "status"
      >;
      payments: TableDef<
        Payment,
        "teacher_id" | "student_id" | "month" | "amount" | "status"
      >;
      notifications: TableDef<
        Notification,
        "teacher_id" | "title" | "body"
      >;
      notification_reads: TableDef<NotificationRead, "notification_id" | "user_id">;
      whatsapp_logs: TableDef<
        WhatsAppLog,
        "teacher_id" | "recipient_phone" | "message_type" | "payload"
      >;
    };
    Views: Record<string, never>;
    Functions: Record<string, never>;
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
  }
