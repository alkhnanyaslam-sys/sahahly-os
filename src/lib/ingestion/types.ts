/**
 * عقود نظام AI Question Ingestion المشتركة بين الوكلاء الثلاثة.
 *
 * ده ملف العقود: أسماء الحالات والجداول والدوال اللي باقي النظام بيبني
 * عليها. الجداول في db/migrations/2026-12-22-ingestion.sql (مقترحة،
 * غير مطبقة على الإنتاج بعد).
 *
 * تقسيم الشغل:
 * - وكيل 1 (البنية): types/rights/drive/store/scan + cron + owner API.
 * - وكيل 2 (الاستخراج/الحل): pipeline.ts فيه processQueue(files, deps)
 *   بعقود محلية (IngestionFile/IngestionStore/RightsDecision)؛ محتاج
 *   adapter (process.ts) يربطه بـstore/drive/rights هنا وبنفس توقيع
 *   ProcessQueueFn تحت عشان الـcron يناديه.
 * - وكيل 3 (الواجهة): يستهلك GET/POST /api/owner/ingestion.
 */

export const INGESTION_FILE_STATUSES = [
  "DISCOVERED",
  "QUEUED",
  "PROCESSING",
  "EXTRACTING",
  "SOLVING",
  "VALIDATING",
  "COMPLETED",
  "PARTIALLY_COMPLETED",
  "FAILED",
  "NEEDS_REVIEW",
] as const;
export type IngestionFileStatus = (typeof INGESTION_FILE_STATUSES)[number];

export const RIGHTS_STATUSES = [
  "official", // وزارة / مصدر رسمي — قابل للخدمة
  "internal", // مادة داخلية للمشروع — قابل للخدمة
  "licensed", // مرخّص وموثّق — قابل للخدمة
  "commercial_unverified", // كتاب تجاري من غير توثيق ترخيص — محجوز
  "unknown", // مش معروف — محجوز لحد ما يتصنّف
] as const;
export type RightsStatus = (typeof RIGHTS_STATUSES)[number];

export const INGESTION_STAGES = ["scan", "extract", "solve", "validate", "publish"] as const;
export type IngestionStage = (typeof INGESTION_STAGES)[number];

export type IngestionJobStatus = "QUEUED" | "PROCESSING" | "COMPLETED" | "FAILED" | "NEEDS_REVIEW";
export type IngestionLogLevel = "debug" | "info" | "warn" | "error";

/** صف ingestion_settings (singleton id=1). */
export interface IngestionSettings {
  id: 1;
  enabled: boolean;
  paused: boolean;
  interval_minutes: number;
  drive_changes_token: string | null;
  last_scan_at: string | null;
  next_scan_at: string | null;
  lock_owner: string | null;
  locked_at: string | null;
  lock_expires_at: string | null;
  created_at: string;
  updated_at: string;
}

/** صف ingestion_files. */
export interface IngestionFile {
  id: string;
  drive_file_id: string;
  name: string;
  mime_type: string | null;
  size_bytes: number | null;
  md5_checksum: string | null;
  drive_version: string | null;
  modified_time: string | null;
  parents: string[];
  web_view_link: string | null;
  status: IngestionFileStatus;
  rights_status: RightsStatus;
  rights_note: string | null;
  page_count: number | null;
  questions_extracted: number;
  questions_published: number;
  questions_held: number;
  questions_duplicates: number;
  questions_source_answers: number;
  questions_ai_answers: number;
  attempts: number;
  last_error: string | null;
  source_available: boolean;
  first_seen_at: string;
  last_seen_at: string;
  last_processed_at: string | null;
  created_at: string;
  updated_at: string;
}

/** صف ingestion_jobs. */
export interface IngestionJob {
  id: string;
  file_id: string;
  stage: IngestionStage;
  status: IngestionJobStatus;
  attempts: number;
  next_retry_at: string | null;
  progress: Record<string, unknown>;
  error: string | null;
  started_at: string | null;
  finished_at: string | null;
  created_at: string;
  updated_at: string;
}

/** صف ingestion_logs. */
export interface IngestionLog {
  id: number;
  file_id: string | null;
  job_id: string | null;
  level: IngestionLogLevel;
  message: string;
  meta: Record<string, unknown>;
  created_at: string;
}

/** صف ingestion_question_links: بصمة سؤال ← مصدره وصفه في البنك/staging. */
export interface IngestionQuestionLink {
  id: string;
  fingerprint: string;
  question_bank_id: string | null;
  staging_id: string | null;
  source_file_id: string | null;
  source_page: number | null;
  created_at: string;
  updated_at: string;
}

/** بيانات ملف كما ترجع من Google Drive REST (بعد التطبيع). */
export interface DriveFileMeta {
  id: string;
  name: string;
  mimeType: string;
  sizeBytes: number | null;
  md5Checksum: string | null;
  version: string | null;
  modifiedTime: string | null;
  createdTime: string | null;
  parents: string[];
  trashed: boolean;
  webViewLink: string | null;
}

export interface ScanResult {
  ok: boolean;
  mode: "full" | "incremental" | "skipped";
  reason?: string;
  discovered: number;
  changed: number;
  unchanged: number;
  queued: number;
  needsReview: number;
  sourceUnavailable: number;
  startedAt: string;
  finishedAt: string;
}

/**
 * عقد الـadapter المطلوب: src/lib/ingestion/process.ts يصدّر processQueue
 * بهذا التوقيع (بيجيب الملفات QUEUED، ينزّلها بـdrive.ts، يحوّل الحقوق
 * لعقد pipeline.ts، وينفّذ IngestionStore فوق store.ts/question_staging).
 * الـcron بيناديها بعد المسح بدفعة محدودة؛ لو الـadapter لسه مش موجود
 * الـcron بيكمل بالمسح بس وبيوثّق ده في الرد والـlogs.
 */
export interface ProcessQueueOptions {
  /** أقصى عدد ملفات/مهام في الدفعة الواحدة. */
  limit?: number;
  /** مهلة ناعمة بالمللي ثانية؛ المعالجة تقف عند حد مهمة بعدها. */
  deadlineMs?: number;
}

export interface ProcessQueueResult {
  ok: boolean;
  processed: number;
  completed: number;
  failed: number;
  held: number;
  published: number;
  remaining?: number;
  error?: string;
}

export type ProcessQueueFn = (options?: ProcessQueueOptions) => Promise<ProcessQueueResult>;

/** إحصاءات لوحة المالك (GET /api/owner/ingestion). */
export interface IngestionStats {
  filesByStatus: Partial<Record<IngestionFileStatus, number>>;
  filesByRights: Partial<Record<RightsStatus, number>>;
  totalFiles: number;
  sourceUnavailable: number;
  questionsExtracted: number;
  questionsPublished: number;
  questionsHeld: number;
  duplicates: number;
  sourceAnswers: number;
  aiAnswers: number;
  jobsQueued: number;
  jobsFailed: number;
}
