/** أنواع صفوف جداول المسابقة كما هي في 040. */

export type ContestStatus =
  | "draft"
  | "scheduled"
  | "active"
  | "judging"
  | "closed"
  | "archived";

export interface ContestRow {
  id: string;
  slug: string;
  title: string;
  description: string | null;
  status: ContestStatus;
  starts_at: string | null;
  ends_at: string | null;
  rules: Record<string, unknown>;
  settings: Record<string, unknown>;
  points_per_file_max: number;
  points_per_day_max: number;
  uploads_per_day_max: number;
  prize_threshold: number;
  created_at: string;
  updated_at: string;
}

export type ParticipantStatus = "registered" | "active" | "disqualified" | "withdrawn";

export interface ParticipantRow {
  id: string;
  contest_id: string;
  user_id: string;
  full_name: string;
  display_name: string;
  whatsapp_number: string;
  whatsapp_verified_at: string | null;
  academic_track: string;
  educational_system: string;
  governorate: string | null;
  center_id: string | null;
  grade_id: string | null;
  participant_status: ParticipantStatus;
  new_questions_count: number;
  created_at: string;
  updated_at: string;
}

export type ProcessingStatus = "uploaded" | "validating" | "processing" | "processed" | "failed";
export type ReviewStatus = "pending" | "approved" | "rejected" | "needs_review" | "duplicate";

export interface UploadRow {
  id: string;
  contest_id: string;
  participant_id: string;
  original_filename: string;
  storage_path: string;
  mime_type: string;
  file_size: number;
  sha256_hash: string;
  perceptual_hash: string | null;
  processing_status: ProcessingStatus;
  review_status: ReviewStatus;
  quality_score: number | null;
  detected_subject: string | null;
  detected_chapter: string | null;
  detected_lesson: string | null;
  classification: Record<string, unknown> | null;
  rejection_reason: string | null;
  duplicate_of: string | null;
  // الأعمدة اللي migration 052_contest_extracted_text بيضيفها، ونفس الباتش
  // بيقراها في pipeline.ts — الحقل ناقص من الـinterface في الباتش الأصلي.
  extracted_text: string | null;
  extracted_pages: unknown | null;
  text_state: "pending" | "ok" | "scanned" | "failed";
  extracted_chars: number | null;
  extracted_at: string | null;
  created_at: string;
  updated_at: string;
}

export type LedgerEventType =
  | "unique_content"
  | "quality"
  | "clarity"
  | "completeness"
  | "classification"
  | "adjustment"
  | "reversal"
  | "cap_adjustment";

export interface LedgerRow {
  id: string;
  contest_id: string;
  participant_id: string;
  upload_id: string | null;
  event_type: LedgerEventType;
  points: number;
  reason: string | null;
  created_by: string | null;
  created_at: string;
}

export interface ConsentRow {
  id: string;
  participant_id: string;
  consent_type: string;
  consent_version: string;
  granted: boolean;
  granted_at: string | null;
  revoked_at: string | null;
  created_at: string;
}

export type JobType =
  | "validate"
  | "fingerprint"
  | "extract"
  | "classify"
  | "quality"
  | "summary"
  | "quiz"
  | "library_ingest";

export interface JobRow {
  id: string;
  upload_id: string;
  job_type: JobType;
  job_status: "queued" | "running" | "done" | "failed" | "dead";
  attempts: number;
  max_attempts: number;
  error_message: string | null;
  run_after: string;
  started_at: string | null;
  completed_at: string | null;
  created_at: string;
}

export interface ReviewRow {
  id: string;
  upload_id: string;
  reviewer_id: string | null;
  review_status: "approved" | "rejected" | "needs_more_review" | "reclassified";
  review_notes: string | null;
  previous_classification: Record<string, unknown> | null;
  new_classification: Record<string, unknown> | null;
  reviewed_at: string;
}

export interface PointRuleRow {
  id: string;
  contest_id: string | null;
  rule_key: string;
  points: number;
  is_active: boolean;
}

export interface LeaderboardRow {
  position: number;
  display_name: string;
  center_name: string | null;
  points: number;
  approved_uploads: number;
}

export interface ContestStaffRow {
  user_id: string;
  role: "contest_admin" | "reviewer" | "participant_manager" | "rewards" | "export";
  granted_by: string | null;
  created_at: string;
}
