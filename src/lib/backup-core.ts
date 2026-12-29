/**
 * منطق نقي للنسخ الاحتياطي المجزأ القابل للإيقاف والاستئناف.
 *
 * الشكل على التخزين (باكت خاص db-backups):
 *   runs/<runId>/manifest.json
 *   runs/<runId>/parts/<table>/<seq>.ndjson.gz   (كل سطر {"table","row"})
 *
 * كل استدعاء خادمي يعالج ميزانية وقت واحدة ثم يحفظ الـmanifest،
 * فالنسخة الكبيرة (question_bank ~139 ألف صف) لا تعلّق طلبًا واحدًا
 * ولا تُحمّل في الذاكرة دفعة واحدة، وأي إيقاف يُستأنف من آخر جزء.
 * الترقيم keyset بمفتاح أساسي واحد، وoffset مرتب لغيره.
 */

export interface BackupTableSpec {
  table: string;
  /** أعمدة المفتاح الأساسي بالترتيب؛ فارغة = ترقيم offset بلا ترتيب مضمون. */
  pkColumns: string[];
  estimatedRows: number | null;
}

export interface BackupPart {
  table: string;
  seq: number;
  path: string;
  rows: number;
  bytes: number;
  sha256: string;
}

export type BackupTableStatus = "pending" | "running" | "done" | "failed";

export interface BackupTableState extends BackupTableSpec {
  status: BackupTableStatus;
  rows: number;
  parts: BackupPart[];
  /** آخر قيمة مفتاح أساسي مفرد وصلنا لها (keyset). */
  cursor: string | number | null;
  /** موضع offset للجداول بلا مفتاح مفرد. */
  offset: number;
  error: string | null;
}

export type BackupRunStatus = "running" | "paused" | "complete" | "failed";

export interface BackupVerifyState {
  status: "not_started" | "running" | "passed" | "failed";
  nextPartIndex: number;
  checkedParts: number;
  checkedRows: number;
  perTable: Record<string, number>;
  error: string | null;
  finishedAt: string | null;
}

export interface BackupManifest {
  version: 2;
  runId: string;
  /** full = كل جداول public الحية؛ scoped = جداول محددة (قبل migration مثلًا). */
  scope: "full" | "scoped";
  status: BackupRunStatus;
  createdAt: string;
  updatedAt: string;
  finishedAt: string | null;
  /** قفل تعاوني: استدعاء واحد يقدّم النسخة في المرة. */
  leaseUntil: string | null;
  inventorySource: "rpc" | "fallback";
  /** سبب عدم الاكتمال لو الحالة failed (جداول فاشلة أو جرد غير مثبت). */
  error?: string | null;
  tables: BackupTableState[];
  verify: BackupVerifyState;
}

export const BACKUP_PAGE_SIZE = 500;
/** تهدئة بين الصفحات حتى لا نشبع قاعدة كانت مشبعة أصلًا. */
export const BACKUP_PAGE_DELAY_MS = 250;
export const BACKUP_LEASE_MS = 90_000;

const TABLE_NAME = /^[a-z_][a-z0-9_]*$/;
const COLUMN_NAME = /^[a-z_][a-z0-9_]*$/;

export function isSafeTableName(name: string): boolean {
  return TABLE_NAME.test(name);
}

export function isSafeColumnName(name: string): boolean {
  return COLUMN_NAME.test(name);
}

export function emptyVerify(): BackupVerifyState {
  return {
    status: "not_started",
    nextPartIndex: 0,
    checkedParts: 0,
    checkedRows: 0,
    perTable: {},
    error: null,
    finishedAt: null,
  };
}

export function newManifest(
  runId: string,
  scope: "full" | "scoped",
  specs: BackupTableSpec[],
  inventorySource: "rpc" | "fallback",
  now = new Date()
): BackupManifest {
  return {
    version: 2,
    runId,
    scope,
    status: "running",
    createdAt: now.toISOString(),
    updatedAt: now.toISOString(),
    finishedAt: null,
    leaseUntil: null,
    inventorySource,
    tables: specs
      .filter((spec) => isSafeTableName(spec.table))
      .map((spec) => ({
        ...spec,
        pkColumns: spec.pkColumns.filter(isSafeColumnName),
        status: "pending" as const,
        rows: 0,
        parts: [],
        cursor: null,
        offset: 0,
        error: null,
      })),
    verify: emptyVerify(),
  };
}

export function manifestTotals(manifest: BackupManifest): {
  tables: number;
  tablesDone: number;
  tablesFailed: number;
  rows: number;
  bytes: number;
  parts: number;
} {
  let rows = 0;
  let bytes = 0;
  let parts = 0;
  let tablesDone = 0;
  let tablesFailed = 0;
  for (const table of manifest.tables) {
    rows += table.rows;
    parts += table.parts.length;
    bytes += table.parts.reduce((sum, part) => sum + part.bytes, 0);
    if (table.status === "done") tablesDone += 1;
    if (table.status === "failed") tablesFailed += 1;
  }
  return { tables: manifest.tables.length, tablesDone, tablesFailed, rows, bytes, parts };
}

/** كل الأجزاء بترتيب ثابت (جدول ثم تسلسل) للتحقق المجزأ. */
export function orderedParts(manifest: BackupManifest): BackupPart[] {
  return manifest.tables.flatMap((table) =>
    [...table.parts].sort((a, b) => a.seq - b.seq)
  );
}

export function partPath(runId: string, table: string, seq: number): string {
  return `runs/${runId}/parts/${table}/${String(seq).padStart(6, "0")}.ndjson.gz`;
}

export function manifestPath(runId: string): string {
  return `runs/${runId}/manifest.json`;
}

/**
 * يعدّ أسطر جزء NDJSON مفكوك ويتحقق أن كل سطر لنفس الجدول المتوقع.
 * يرمي عند أي سطر فاسد — التحقق لا يمرر نسخة مشكوكًا فيها.
 */
export function countPartLines(text: string, expectedTable: string): number {
  let lines = 0;
  for (const line of text.split("\n")) {
    if (!line.trim()) continue;
    const parsed = JSON.parse(line) as { table?: unknown; row?: unknown };
    if (parsed.table !== expectedTable || typeof parsed.row !== "object" || parsed.row === null) {
      throw new Error(`سطر فاسد في جزء ${expectedTable}.`);
    }
    lines += 1;
  }
  return lines;
}

/**
 * قائمة احتياطية لو دالة الجرد (migration 050) لسه ما اتطبقتش:
 * كل جدول معروف من الكود والـmigrations، بما فيه اللي كان ناقصًا
 * (question_bank ورفاقه). الجرد الحي من RPC هو المصدر الأساسي بعدها،
 * وأي جدول حي جديد يدخل تلقائيًا.
 */
const FALLBACK_PK: Record<string, string[]> = {
  platform_admins: ["user_id"],
  student_profiles: ["user_id"],
  quiz_answer_keys: ["session_id"],
  usage_counters: ["teacher_id", "month", "metric"],
  rate_limit_hits: ["bucket", "subject_key", "window_start"],
  notification_reads: ["notification_id", "user_id"],
  mail_quota: ["day", "account"],
  subject_grades: ["subject_id", "grade_id"],
  bank_subjects_cache: ["subject"],
  ministry_counts_cache: ["subject"],
  bank_chapters_cache: ["gate_open", "subject"],
  printable_counts_cache: ["gate_open", "subject"],
};

export const FALLBACK_BACKUP_TABLES: string[] = [
  "academic_terms",
  "academic_years",
  "account_entitlements",
  "admin_audit_log",
  "ai_provider_log",
  "assessment_attempts",
  "assessment_questions",
  "assessments",
  "assistants",
  "attendance",
  "bank_chapters_cache",
  "bank_subjects_cache",
  "billing_events",
  "billing_invoices",
  "billing_plans",
  "billing_subscriptions",
  "broadcasts",
  "content_fingerprints",
  "content_processing_jobs",
  "content_review",
  "contest_consents",
  "contest_otp_challenges",
  "contest_participants",
  "contest_point_rules",
  "contest_points_ledger",
  "contest_staff",
  "contest_uploads",
  "contest_whatsapp_events",
  "contests",
  "curricula",
  "curriculum_node_aliases",
  "curriculum_nodes",
  "curriculum_skills",
  "curriculum_subjects",
  "education_grades",
  "education_stages",
  "education_systems",
  "education_tracks",
  "enrollment_requests",
  "exam_check_log",
  "exam_rounds",
  "external_book_chunks",
  "external_books",
  "group_invites",
  "groups",
  "growth_attributions",
  "growth_commissions",
  "growth_referral_codes",
  "growth_referral_plan_settings",
  "ingestion_files",
  "ingestion_jobs",
  "ingestion_logs",
  "ingestion_question_links",
  "ingestion_settings",
  "library_books",
  "learning_outcomes",
  "library_indexes",
  "login_attempts",
  "mail_quota",
  "ministry_counts_cache",
  "ministry_practice_answers",
  "notification_reads",
  "notifications",
  "passages",
  "payments",
  "plans",
  "platform_admins",
  "platform_settings",
  "printable_counts_cache",
  "push_subscriptions",
  "question_bank",
  "question_curriculum_links",
  "question_grades",
  "question_staging",
  "quiz_answer_keys",
  "quiz_sessions",
  "rate_limit_hits",
  "review_week_marks",
  "source_books",
  "source_files",
  "student_exam_dates",
  "student_lessons",
  "student_materials",
  "student_mistakes",
  "student_profiles",
  "student_summaries",
  "students",
  "study_plans",
  "subject_grades",
  "subjects",
  "submissions",
  "subscription_events",
  "subscriptions",
  "support_tickets",
  "teacher_summaries",
  "teacher_whatsapp_settings",
  "teachers",
  "usage_counters",
  "whatsapp_logs",
];

export function fallbackSpecs(only?: string[]): BackupTableSpec[] {
  const names = only && only.length > 0 ? only : FALLBACK_BACKUP_TABLES;
  return names.map((table) => ({
    table,
    pkColumns: FALLBACK_PK[table] ?? ["id"],
    estimatedRows: null,
  }));
}

/** جداول فيها أسرار/هواتف: تُنسخ في الباكت الخاص فقط، ولا تظهر صفوفها في أي واجهة. */
export const SENSITIVE_BACKUP_TABLES = new Set([
  "platform_settings",
  "teacher_whatsapp_settings",
  "push_subscriptions",
  "login_attempts",
  "contest_otp_challenges",
  "teachers",
  "students",
  "student_profiles",
  "ingestion_settings",
]);
