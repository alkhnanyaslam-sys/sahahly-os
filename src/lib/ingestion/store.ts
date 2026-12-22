/**
 * طبقة تخزين نظام الـingestion فوق Supabase (service role من السيرفر فقط،
 * بنفس نمط المشروع: createAdminClient من @/lib/supabase/server).
 *
 * الجداول لسه مش في أنواع Database المولّدة (والـmigration مقترحة غير
 * مطبقة)، فالوصول بيتم بـcast زي src/app/api/owner/books/route.ts.
 * كل دالة بترمي Error برسالة واضحة عند فشل القاعدة — مفيش فشل صامت.
 */
import { createAdminClient } from "@/lib/supabase/server";
import { isServable } from "./rights";
import type {
  DriveFileMeta,
  IngestionFile,
  IngestionFileStatus,
  IngestionJob,
  IngestionJobStatus,
  IngestionLog,
  IngestionLogLevel,
  IngestionQuestionLink,
  IngestionSettings,
  IngestionStage,
  IngestionStats,
  RightsStatus,
} from "./types";
import { INGESTION_FILE_STATUSES, RIGHTS_STATUSES } from "./types";

type AnyTable = any;

function db() {
  return createAdminClient() as unknown as { from: (table: string) => AnyTable };
}

function fail(action: string, error: { message: string } | null): never {
  throw new Error(`ingestion store: ${action} فشل: ${error?.message ?? "خطأ غير معروف"}`);
}

const nowIso = () => new Date().toISOString();

// ---------------------------------------------------------------------------
// الإعدادات والقفل
// ---------------------------------------------------------------------------

export async function getSettings(): Promise<IngestionSettings> {
  const { data, error } = await db().from("ingestion_settings").select("*").eq("id", 1).maybeSingle();
  if (error) fail("قراءة ingestion_settings", error);
  if (data) return data as IngestionSettings;
  // أول تشغيل قبل تطبيق الـseed: أنشئ الصف الافتراضي (مقفول enabled=false).
  const { data: created, error: insertError } = await db()
    .from("ingestion_settings")
    .insert({ id: 1 })
    .select("*")
    .single();
  if (insertError) fail("إنشاء ingestion_settings", insertError);
  return created as IngestionSettings;
}

export async function updateSettings(
  patch: Partial<Omit<IngestionSettings, "id" | "created_at">>
): Promise<IngestionSettings> {
  const { data, error } = await db()
    .from("ingestion_settings")
    .update({ ...patch, updated_at: nowIso() })
    .eq("id", 1)
    .select("*")
    .single();
  if (error) fail("تحديث ingestion_settings", error);
  return data as IngestionSettings;
}

/**
 * أخذ قفل منع التزامن بتحديث شرطي ذري: بينجح بس لو مفيش قفل حي.
 * يرجّع true لو القفل بقى بتاعك. القفل له انتهاء عشان عملية ماتت
 * ماتعلّقش النظام للأبد.
 */
export async function tryAcquireLock(owner: string, ttlSeconds = 900): Promise<boolean> {
  await getSettings(); // تأكد إن صف الـsingleton موجود
  const now = new Date();
  const { data, error } = await db()
    .from("ingestion_settings")
    .update({
      lock_owner: owner,
      locked_at: now.toISOString(),
      lock_expires_at: new Date(now.getTime() + ttlSeconds * 1000).toISOString(),
      updated_at: now.toISOString(),
    })
    .eq("id", 1)
    .or(`lock_expires_at.is.null,lock_expires_at.lt.${now.toISOString()},lock_owner.eq.${owner}`)
    .select("id");
  if (error) fail("أخذ قفل ingestion", error);
  return Array.isArray(data) && data.length > 0;
}

export async function releaseLock(owner: string): Promise<void> {
  const { error } = await db()
    .from("ingestion_settings")
    .update({ lock_owner: null, locked_at: null, lock_expires_at: null, updated_at: nowIso() })
    .eq("id", 1)
    .eq("lock_owner", owner);
  if (error) fail("تحرير قفل ingestion", error);
}

/** تمديد القفل أثناء شغل طويل (وكيل المعالجة بيناديها دوريًا). */
export async function heartbeatLock(owner: string, ttlSeconds = 900): Promise<boolean> {
  const now = new Date();
  const { data, error } = await db()
    .from("ingestion_settings")
    .update({
      lock_expires_at: new Date(now.getTime() + ttlSeconds * 1000).toISOString(),
      updated_at: now.toISOString(),
    })
    .eq("id", 1)
    .eq("lock_owner", owner)
    .select("id");
  if (error) fail("تمديد قفل ingestion", error);
  return Array.isArray(data) && data.length > 0;
}

// ---------------------------------------------------------------------------
// الملفات
// ---------------------------------------------------------------------------

export async function getFileByDriveId(driveFileId: string): Promise<IngestionFile | null> {
  const { data, error } = await db()
    .from("ingestion_files")
    .select("*")
    .eq("drive_file_id", driveFileId)
    .maybeSingle();
  if (error) fail("قراءة ingestion_files", error);
  return (data as IngestionFile) ?? null;
}

export async function getFileById(id: string): Promise<IngestionFile | null> {
  const { data, error } = await db().from("ingestion_files").select("*").eq("id", id).maybeSingle();
  if (error) fail("قراءة ingestion_files", error);
  return (data as IngestionFile) ?? null;
}

export async function listFiles(options: {
  status?: IngestionFileStatus;
  rightsStatus?: RightsStatus;
  limit?: number;
  offset?: number;
} = {}): Promise<IngestionFile[]> {
  let query = db()
    .from("ingestion_files")
    .select("*")
    .order("updated_at", { ascending: false })
    .range(options.offset ?? 0, (options.offset ?? 0) + (options.limit ?? 200) - 1);
  if (options.status) query = query.eq("status", options.status);
  if (options.rightsStatus) query = query.eq("rights_status", options.rightsStatus);
  const { data, error } = await query;
  if (error) fail("قائمة ingestion_files", error);
  return (data ?? []) as IngestionFile[];
}

/** كل الملفات المعروفة (للمقارنة في المسح الكامل) — drive_file_id ← صف. */
export async function mapFilesByDriveId(): Promise<Map<string, IngestionFile>> {
  const map = new Map<string, IngestionFile>();
  const pageSize = 1000;
  for (let offset = 0; ; offset += pageSize) {
    const page = await listFiles({ limit: pageSize, offset });
    for (const file of page) map.set(file.drive_file_id, file);
    if (page.length < pageSize) break;
  }
  return map;
}

export interface UpsertFileInput {
  meta: DriveFileMeta;
  status: IngestionFileStatus;
  rightsStatus: RightsStatus;
  rightsNote?: string | null;
}

/** إنشاء/تحديث ملف بمفتاح drive_file_id. الحالة والحقوق من المستدعي (scan/rights). */
export async function upsertIngestionFile(input: UpsertFileInput): Promise<IngestionFile> {
  const { meta } = input;
  const row = {
    drive_file_id: meta.id,
    name: meta.name,
    mime_type: meta.mimeType,
    size_bytes: meta.sizeBytes,
    md5_checksum: meta.md5Checksum,
    drive_version: meta.version,
    modified_time: meta.modifiedTime,
    parents: meta.parents,
    web_view_link: meta.webViewLink,
    status: input.status,
    rights_status: input.rightsStatus,
    rights_note: input.rightsNote ?? null,
    source_available: true,
    last_seen_at: nowIso(),
    updated_at: nowIso(),
  };
  const { data, error } = await db()
    .from("ingestion_files")
    .upsert(row, { onConflict: "drive_file_id" })
    .select("*")
    .single();
  if (error) fail("upsert ingestion_files", error);
  return data as IngestionFile;
}

export async function updateFile(
  id: string,
  patch: Partial<Omit<IngestionFile, "id" | "drive_file_id" | "created_at">>
): Promise<IngestionFile> {
  const { data, error } = await db()
    .from("ingestion_files")
    .update({ ...patch, updated_at: nowIso() })
    .eq("id", id)
    .select("*")
    .single();
  if (error) fail("تحديث ingestion_files", error);
  return data as IngestionFile;
}

/**
 * الملف اختفى من Drive: source_available=false بس. الأسئلة المنشورة
 * لا تُحذف ولا تتغير حالتها — غياب المصدر مش قرار حذف.
 */
export async function markSourceUnavailable(driveFileIds: string[]): Promise<number> {
  if (driveFileIds.length === 0) return 0;
  const { data, error } = await db()
    .from("ingestion_files")
    .update({ source_available: false, updated_at: nowIso() })
    .in("drive_file_id", driveFileIds)
    .eq("source_available", true)
    .select("id");
  if (error) fail("تعليم مصدر غير متاح", error);
  return Array.isArray(data) ? data.length : 0;
}

// ---------------------------------------------------------------------------
// المهام
// ---------------------------------------------------------------------------

/**
 * إنشاء مهمة مرحلة لملف. لو فيه مهمة نشطة لنفس (ملف، مرحلة) بيرجع
 * الموجودة بدل ما يكرر (الـunique index الجزئي في الـmigration بيحمي).
 */
export async function enqueueJob(fileId: string, stage: IngestionStage): Promise<IngestionJob> {
  const { data, error } = await db()
    .from("ingestion_jobs")
    .insert({ file_id: fileId, stage, status: "QUEUED" })
    .select("*")
    .single();
  if (!error) return data as IngestionJob;
  if ((error as { code?: string }).code === "23505") {
    const { data: existing, error: readError } = await db()
      .from("ingestion_jobs")
      .select("*")
      .eq("file_id", fileId)
      .eq("stage", stage)
      .in("status", ["QUEUED", "PROCESSING"])
      .order("created_at", { ascending: true })
      .limit(1)
      .maybeSingle();
    if (readError) fail("قراءة مهمة نشطة موجودة", readError);
    if (existing) return existing as IngestionJob;
  }
  fail("إنشاء ingestion_jobs", error);
}

export async function updateJob(
  id: string,
  patch: Partial<Omit<IngestionJob, "id" | "file_id" | "created_at">>
): Promise<IngestionJob> {
  const { data, error } = await db()
    .from("ingestion_jobs")
    .update({ ...patch, updated_at: nowIso() })
    .eq("id", id)
    .select("*")
    .single();
  if (error) fail("تحديث ingestion_jobs", error);
  return data as IngestionJob;
}

export async function listJobs(options: {
  status?: IngestionJobStatus;
  fileId?: string;
  limit?: number;
} = {}): Promise<IngestionJob[]> {
  let query = db()
    .from("ingestion_jobs")
    .select("*")
    .order("created_at", { ascending: true })
    .limit(options.limit ?? 200);
  if (options.status) query = query.eq("status", options.status);
  if (options.fileId) query = query.eq("file_id", options.fileId);
  const { data, error } = await query;
  if (error) fail("قائمة ingestion_jobs", error);
  return (data ?? []) as IngestionJob[];
}

/**
 * إعادة الملفات/المهام الفاشلة للطابور (action: retry_failed).
 * الملف المحجوز حقوقيًا بيرجع NEEDS_REVIEW مش QUEUED — إعادة المحاولة
 * لا تتجاوز بوابة الحقوق.
 */
export async function retryFailed(): Promise<{ files: number; jobs: number }> {
  const failedFiles = await listFiles({ status: "FAILED", limit: 1000 });
  let files = 0;
  for (const file of failedFiles) {
    const servable = isServable(file.rights_status);
    await updateFile(file.id, {
      status: servable ? "QUEUED" : "NEEDS_REVIEW",
      last_error: null,
    });
    if (servable) await enqueueJob(file.id, "extract");
    files += 1;
  }

  const { data, error } = await db()
    .from("ingestion_jobs")
    .update({ status: "QUEUED", error: null, next_retry_at: null, updated_at: nowIso() })
    .eq("status", "FAILED")
    .select("id");
  if (error) fail("إعادة مهام فاشلة", error);
  return { files, jobs: Array.isArray(data) ? data.length : 0 };
}

// ---------------------------------------------------------------------------
// السجلات
// ---------------------------------------------------------------------------

export async function addLog(input: {
  level?: IngestionLogLevel;
  message: string;
  fileId?: string | null;
  jobId?: string | null;
  meta?: Record<string, unknown>;
}): Promise<void> {
  const { error } = await db().from("ingestion_logs").insert({
    level: input.level ?? "info",
    message: input.message,
    file_id: input.fileId ?? null,
    job_id: input.jobId ?? null,
    meta: input.meta ?? {},
  });
  // فشل التسجيل ما يوقفش الشغل، بس ما يعديش صامت في سجل السيرفر.
  if (error) console.error("ingestion log insert failed:", error.message, input.message);
}

export async function listLogs(options: {
  fileId?: string;
  limit?: number;
} = {}): Promise<IngestionLog[]> {
  let query = db()
    .from("ingestion_logs")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(options.limit ?? 100);
  if (options.fileId) query = query.eq("file_id", options.fileId);
  const { data, error } = await query;
  if (error) fail("قائمة ingestion_logs", error);
  return (data ?? []) as IngestionLog[];
}

// ---------------------------------------------------------------------------
// روابط الأسئلة (منع التكرار) — عقد وكيل المعالجة
// ---------------------------------------------------------------------------

export async function findLinkByFingerprint(
  fingerprint: string
): Promise<IngestionQuestionLink | null> {
  const { data, error } = await db()
    .from("ingestion_question_links")
    .select("*")
    .eq("fingerprint", fingerprint)
    .maybeSingle();
  if (error) fail("بحث بصمة سؤال", error);
  return (data as IngestionQuestionLink) ?? null;
}

/** ربط بصمة سؤال بمصدرها وصفه. upsert بالبصمة: إعادة المعالجة لا تكرر. */
export async function linkQuestion(input: {
  fingerprint: string;
  questionBankId?: string | null;
  stagingId?: string | null;
  sourceFileId?: string | null;
  sourcePage?: number | null;
}): Promise<IngestionQuestionLink> {
  const { data, error } = await db()
    .from("ingestion_question_links")
    .upsert(
      {
        fingerprint: input.fingerprint,
        question_bank_id: input.questionBankId ?? null,
        staging_id: input.stagingId ?? null,
        source_file_id: input.sourceFileId ?? null,
        source_page: input.sourcePage ?? null,
        updated_at: nowIso(),
      },
      { onConflict: "fingerprint" }
    )
    .select("*")
    .single();
  if (error) fail("ربط سؤال بمصدره", error);
  return data as IngestionQuestionLink;
}

// ---------------------------------------------------------------------------
// إحصاءات لوحة المالك
// ---------------------------------------------------------------------------

export async function getStats(): Promise<IngestionStats> {
  const files = await mapFilesByDriveId().then((map) => [...map.values()]);
  const filesByStatus: IngestionStats["filesByStatus"] = {};
  const filesByRights: IngestionStats["filesByRights"] = {};
  for (const status of INGESTION_FILE_STATUSES) filesByStatus[status] = 0;
  for (const rights of RIGHTS_STATUSES) filesByRights[rights] = 0;

  let sourceUnavailable = 0;
  let questionsExtracted = 0;
  let questionsPublished = 0;
  let questionsHeld = 0;
  let duplicates = 0;
  let sourceAnswers = 0;
  let aiAnswers = 0;
  for (const file of files) {
    filesByStatus[file.status] = (filesByStatus[file.status] ?? 0) + 1;
    filesByRights[file.rights_status] = (filesByRights[file.rights_status] ?? 0) + 1;
    if (!file.source_available) sourceUnavailable += 1;
    questionsExtracted += file.questions_extracted ?? 0;
    questionsPublished += file.questions_published ?? 0;
    questionsHeld += file.questions_held ?? 0;
    duplicates += file.questions_duplicates ?? 0;
    sourceAnswers += file.questions_source_answers ?? 0;
    aiAnswers += file.questions_ai_answers ?? 0;
  }

  const queued = await listJobs({ status: "QUEUED", limit: 1000 });
  const failed = await listJobs({ status: "FAILED", limit: 1000 });

  return {
    filesByStatus,
    filesByRights,
    totalFiles: files.length,
    sourceUnavailable,
    questionsExtracted,
    questionsPublished,
    questionsHeld,
    duplicates,
    sourceAnswers,
    aiAnswers,
    jobsQueued: queued.length,
    jobsFailed: failed.length,
  };
}
