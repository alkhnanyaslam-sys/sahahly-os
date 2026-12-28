/**
 * Adapter الدمج: يربط عقود البنية (types/store/drive/rights) بخط
 * المعالجة (pipeline.ts) ويصدّر processQueue بتوقيع ProcessQueueFn
 * الذي يناديه الـcron بعد المسح.
 *
 * - يجلب الملفات QUEUED/PARTIALLY_COMPLETED القابلة للخدمة حقوقيًا فقط؛
 *   التجاري غير الموثق/المجهول لا يُنزَّل ولا يُستخرج أصلًا (محجوز
 *   NEEDS_REVIEW من مرحلة المسح).
 * - ينزّل من Drive، يحوّل النوع (نص/PDF نصي/PDF مصوّر/صورة/DOCX)،
 *   ويشغّل pipeline.processFile الذي يدخل في question_staging فقط —
 *   لا كتابة في question_bank هنا، والترقية للبنك تمر على load-gate.
 * - التقدم يُحفظ في ingestion_jobs.progress والعدّادات في
 *   ingestion_files، فالاستكمال بعد فشل/إعادة تشغيل يبدأ من آخر جزء.
 * - لا حذف ولا استبدال صف معتمد في أي مسار.
 */
import { inflateRawSync } from "node:zlib";
import { createAdminClient } from "@/lib/supabase/server";
import { downloadDriveFile } from "./drive";
import { extractPdfTextPages } from "./extract";
import {
  processFile,
  type FileProgress,
  type FileState,
  type IngestionFile as PipelineFile,
  type IngestionStore,
  type RightsDecision,
  type StagingRow,
} from "./pipeline";
import { isServable } from "./rights";
import {
  addLog,
  enqueueJob,
  findLinkByFingerprint,
  linkQuestion,
  listFiles,
  listJobs,
  updateFile,
  updateJob,
} from "./store";
import type {
  IngestionFile,
  IngestionFileStatus,
  ProcessQueueOptions,
  ProcessQueueResult,
  RightsStatus,
} from "./types";

type AnyTable = any;

function db() {
  return createAdminClient() as unknown as { from: (table: string) => AnyTable };
}

const MAX_DOWNLOAD_BYTES = Number(process.env.INGESTION_MAX_FILE_BYTES ?? "") || 50 * 1024 * 1024;

function toRightsDecision(file: IngestionFile): RightsDecision {
  const map: Record<RightsStatus, RightsDecision["status"]> = {
    official: "official",
    internal: "internal",
    licensed: "licensed_documented",
    commercial_unverified: "commercial_undocumented",
    unknown: "unknown",
  };
  return { status: map[file.rights_status], basis: file.rights_note };
}

const STATE_TO_STATUS: Record<FileState, IngestionFileStatus> = {
  queued: "QUEUED",
  checking_rights: "PROCESSING",
  extracting: "EXTRACTING",
  solving: "SOLVING",
  validating: "VALIDATING",
  storing: "VALIDATING",
  completed: "COMPLETED",
  partial: "PARTIALLY_COMPLETED",
  needs_review: "NEEDS_REVIEW",
  failed: "FAILED",
};

/** عدّادات إجابات لكل ملف أثناء التشغيل، تُكتب مع التقدم. */
interface AnswerCounters {
  source: number;
  ai: number;
}

/**
 * تنفيذ IngestionStore فوق store.ts + question_staging.
 * الحقول الإضافية (بصمة/أصل إجابة/شرح/تصنيف) تُحفظ في
 * ingestion_question_links (بصمة) وفي note بصيغة منظمة قابلة للقراءة،
 * لأن أعمدة staging الحالية لا تحملها — لا اختراع أعمدة على جدول حي.
 */
function makeStore(file: IngestionFile, counters: AnswerCounters): IngestionStore {
  return {
    async getProgress(fileId: string): Promise<FileProgress | null> {
      const jobs = await listJobs({ fileId, limit: 50 });
      const job = jobs.filter((j) => j.stage === "extract").at(-1);
      const progress = job?.progress as Partial<FileProgress> | undefined;
      if (!progress || typeof progress.nextChunkIndex !== "number") return null;
      return {
        fileId,
        state: (progress.state as FileState) ?? "queued",
        nextChunkIndex: progress.nextChunkIndex,
        totalChunks: progress.totalChunks ?? 0,
        stored: progress.stored ?? 0,
        duplicates: progress.duplicates ?? 0,
        needsReview: progress.needsReview ?? 0,
        lastError: progress.lastError ?? null,
      };
    },

    async saveProgress(progress: FileProgress): Promise<void> {
      const job = await enqueueJob(file.id, "extract");
      const terminal =
        progress.state === "completed" ||
        progress.state === "failed" ||
        progress.state === "needs_review";
      await updateJob(job.id, {
        status:
          progress.state === "completed"
            ? "COMPLETED"
            : progress.state === "failed"
              ? "FAILED"
              : progress.state === "needs_review"
                ? "NEEDS_REVIEW"
                : "PROCESSING",
        progress: { ...progress },
        error: progress.lastError,
        started_at: job.started_at ?? new Date().toISOString(),
        finished_at: terminal ? new Date().toISOString() : null,
      });
      await updateFile(file.id, {
        status: STATE_TO_STATUS[progress.state],
        questions_extracted: progress.stored + progress.duplicates,
        questions_published: progress.stored,
        questions_held: progress.needsReview,
        questions_duplicates: progress.duplicates,
        questions_source_answers: counters.source,
        questions_ai_answers: counters.ai,
        last_error: progress.lastError,
        last_processed_at: new Date().toISOString(),
      });
    },

    async findByFingerprint(fingerprint: string): Promise<{ id: string } | null> {
      const link = await findLinkByFingerprint(fingerprint);
      if (!link) return null;
      const id = link.staging_id ?? link.question_bank_id;
      return id ? { id } : null;
    },

    async insertStaging(row: StagingRow): Promise<{ id: string; duplicate: boolean }> {
      const existing = await findLinkByFingerprint(row.fingerprint);
      if (existing?.staging_id) return { id: existing.staging_id, duplicate: true };

      const meta = [
        `ingestion:fingerprint=${row.fingerprint}`,
        `answer_origin=${row.answer_origin}`,
        `answer_status=${row.answer_status}`,
        row.correct_index !== null ? `correct_index=${row.correct_index}` : null,
        `type=${row.type}`,
        row.figure_ref ? `figure_ref=${row.figure_ref}` : null,
        row.passage_ref ? `passage_ref=${row.passage_ref}` : null,
        row.unit ? `unit=${row.unit}` : null,
        row.term ? `term=${row.term}` : null,
        row.difficulty ? `difficulty=${row.difficulty}` : null,
        row.explanation ? `explanation=${row.explanation}` : null,
      ]
        .filter(Boolean)
        .join(" | ");
      const note = [row.note, meta].filter(Boolean).join(" || ");

      const { data, error } = await db()
        .from("question_staging")
        .insert({
          subject: row.subject,
          level: row.level,
          stage: row.stage,
          lesson_key: row.lesson_key,
          question: row.passage_text
            ? `${row.passage_text}\n\n${row.question}`
            : row.question,
          options: row.options,
          answer: row.answer,
          has_figure: row.has_figure,
          source_file: row.source_file,
          source_page: row.source_page,
          status: row.status,
          note,
          printed_number: row.printed_number,
        })
        .select("id")
        .single();
      if (error) throw new Error(`إدخال question_staging فشل: ${error.message}`);

      await linkQuestion({
        fingerprint: row.fingerprint,
        stagingId: String(data.id),
        sourceFileId: file.id,
        sourcePage: row.source_page,
      });
      if (row.answer_origin === "ai_generated") counters.ai += 1;
      else if (row.answer_origin !== "missing") counters.source += 1;
      return { id: String(data.id), duplicate: false };
    },

    async linkDuplicateSource(
      existingId: string,
      source: {
        fileId: string;
        fileName: string;
        page: number | null;
        printedNumber: string | null;
      }
    ): Promise<void> {
      // لا ندهس رابط البصمة الأصلي ولا نلمس الصف الموجود؛ نسجل المصدر
      // الإضافي في السجل فقط (ربط متعدد المصادر يحتاج جدولًا لاحقًا).
      await addLog({
        level: "info",
        fileId: file.id,
        message: `سؤال مكرر مرتبط بصف موجود ${existingId} من مصدر إضافي ${source.fileName}`,
        meta: { existingId, page: source.page, printedNumber: source.printedNumber },
      });
    },
  };
}

/** استخراج نص DOCX (zip + word/document.xml) دون حزم إضافية. */
export function extractDocxText(bytes: ArrayBuffer): string | null {
  const buf = Buffer.from(bytes);
  // بحث عن End of Central Directory
  let eocd = -1;
  for (let i = buf.length - 22; i >= 0 && i >= buf.length - 22 - 65536; i -= 1) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) return null;
  const entries = buf.readUInt16LE(eocd + 10);
  let offset = buf.readUInt32LE(eocd + 16);
  for (let n = 0; n < entries; n += 1) {
    // كل الإزاحات والأحجام من الملف نفسه: أي قراءة بره الحدود = ملف تالف.
    if (offset + 46 > buf.length) return null;
    if (buf.readUInt32LE(offset) !== 0x02014b50) return null;
    const method = buf.readUInt16LE(offset + 10);
    const compressedSize = buf.readUInt32LE(offset + 20);
    const nameLen = buf.readUInt16LE(offset + 28);
    const extraLen = buf.readUInt16LE(offset + 30);
    const commentLen = buf.readUInt16LE(offset + 32);
    const localOffset = buf.readUInt32LE(offset + 42);
    const name = buf.subarray(offset + 46, offset + 46 + nameLen).toString("utf8");
    if (name === "word/document.xml") {
      if (localOffset + 30 > buf.length) return null;
      const localNameLen = buf.readUInt16LE(localOffset + 26);
      const localExtraLen = buf.readUInt16LE(localOffset + 28);
      const dataStart = localOffset + 30 + localNameLen + localExtraLen;
      if (dataStart > buf.length || compressedSize > buf.length - dataStart) return null;
      const compressed = buf.subarray(dataStart, dataStart + compressedSize);
      // سقف فك الضغط: DOCX صغير ممكن يفك لمئات الميجا (zip bomb) ويوقع
      // الدالة. 20 ميجا XML أكتر بكتير من أي مستند دراسي حقيقي.
      const MAX_XML_BYTES = 20 * 1024 * 1024;
      let xml: string | null;
      try {
        xml =
          method === 0
            ? compressed.length <= MAX_XML_BYTES
              ? compressed.toString("utf8")
              : null
            : method === 8
              ? inflateRawSync(compressed, { maxOutputLength: MAX_XML_BYTES }).toString("utf8")
              : null;
      } catch {
        return null;
      }
      if (!xml) return null;
      return xml
        .replace(/<w:p[ >]/g, "\n<w:p ")
        .replace(/<[^>]+>/g, "")
        .replace(/&amp;/g, "&")
        .replace(/&lt;/g, "<")
        .replace(/&gt;/g, ">")
        .replace(/&quot;/g, '"')
        .replace(/\n{3,}/g, "\n\n")
        .trim();
    }
    offset += 46 + nameLen + extraLen + commentLen;
  }
  return null;
}

async function toPipelineFile(file: IngestionFile): Promise<PipelineFile> {
  const base: PipelineFile = {
    id: file.id,
    name: file.name,
    kind: "text",
    rights: toRightsDecision(file),
  };
  if (file.size_bytes && file.size_bytes > MAX_DOWNLOAD_BYTES) {
    throw new Error(
      `الملف أكبر من سقف التنزيل (${MAX_DOWNLOAD_BYTES} بايت) — يحتاج تقسيمًا أو رفع السقف`
    );
  }
  const { bytes, contentType } = await downloadDriveFile(file.drive_file_id, file.mime_type);
  const mime = file.mime_type ?? contentType;

  if (mime === "text/plain" || file.name.toLowerCase().endsWith(".txt")) {
    return { ...base, kind: "text", text: Buffer.from(bytes).toString("utf8") };
  }
  if (
    mime === "application/vnd.openxmlformats-officedocument.wordprocessingml.document" ||
    file.name.toLowerCase().endsWith(".docx")
  ) {
    const text = extractDocxText(bytes);
    if (!text) throw new Error("تعذّر استخراج نص DOCX");
    return { ...base, kind: "text", text };
  }
  if (mime.startsWith("image/")) {
    return {
      ...base,
      kind: "image",
      mimeType: mime,
      base64: Buffer.from(bytes).toString("base64"),
    };
  }
  // PDF (بما فيه Google Docs المصدّرة PDF من drive.ts)
  const pages = await extractPdfTextPages(new Uint8Array(bytes));
  if (pages) return { ...base, kind: "pdf_text", pages };
  return {
    ...base,
    kind: "pdf_scanned",
    mimeType: "application/pdf",
    base64: Buffer.from(bytes).toString("base64"),
  };
}

/**
 * معالجة دفعة من الطابور. فشل ملف لا يوقف الباقي، والمهلة الناعمة
 * تُفحص بين الملفات. الملفات غير القابلة للخدمة حقوقيًا لا تُلمس.
 */
export async function processQueue(
  options: ProcessQueueOptions = {}
): Promise<ProcessQueueResult> {
  const limit = options.limit ?? 5;
  const deadline = options.deadlineMs ? Date.now() + options.deadlineMs : null;
  const result: ProcessQueueResult = {
    ok: true,
    processed: 0,
    completed: 0,
    failed: 0,
    held: 0,
    published: 0,
  };

  const queued = [
    ...(await listFiles({ status: "QUEUED", limit })),
    ...(await listFiles({ status: "PARTIALLY_COMPLETED", limit })),
  ]
    .filter((f) => f.source_available && isServable(f.rights_status))
    .slice(0, limit);
  result.remaining = queued.length;

  for (const file of queued) {
    if (deadline && Date.now() > deadline) break;
    result.processed += 1;
    result.remaining = Math.max(0, (result.remaining ?? 0) - 1);
    const counters: AnswerCounters = {
      source: file.questions_source_answers ?? 0,
      ai: file.questions_ai_answers ?? 0,
    };
    try {
      await updateFile(file.id, {
        status: "PROCESSING",
        attempts: (file.attempts ?? 0) + 1,
      });
      const pipelineFile = await toPipelineFile(file);
      const outcome = await processFile(pipelineFile, {
        store: makeStore(file, counters),
      });
      result.published += outcome.stored;
      result.held += outcome.needsReview;
      if (outcome.state === "completed") result.completed += 1;
      else if (outcome.state === "failed") result.failed += 1;
      else if (outcome.state === "needs_review") result.held += 1;
      await addLog({
        level: outcome.state === "failed" ? "error" : "info",
        fileId: file.id,
        message: `معالجة ${file.name}: ${outcome.state} — مخزّن ${outcome.stored}، مكرر ${outcome.duplicates}، مراجعة ${outcome.needsReview}`,
        meta: { reason: outcome.reason, conflicts: outcome.conflicts },
      });
    } catch (error) {
      result.failed += 1;
      const message = error instanceof Error ? error.message : String(error);
      await updateFile(file.id, { status: "FAILED", last_error: message }).catch(
        () => undefined
      );
      await addLog({ level: "error", fileId: file.id, message }).catch(() => undefined);
    }
  }
  return result;
}

/** عدّ صفوف question_staging (head count) لعدّ قبل/بعد في اختبار الملف الواحد. */
export async function stagingRowCount(): Promise<number | null> {
  const { count, error } = await db()
    .from("question_staging")
    .select("id", { count: "exact", head: true });
  if (error) return null;
  return typeof count === "number" ? count : null;
}

export interface SingleFileTestResult {
  dryRun: boolean;
  fileId: string;
  fileName: string;
  rightsStatus: RightsStatus;
  state: string;
  /** أسئلة كانت هتدخل staging (dry) أو دخلت فعلًا. */
  wouldStore: number;
  duplicates: number;
  needsReview: number;
  stagingBefore: number | null;
  stagingAfter: number | null;
  reason?: string | null;
}

/**
 * اختبار ملف واحد صغير قابل للخدمة حقوقيًا (رسمي/داخلي/مرخّص فقط —
 * التجاري/المجهول بيترفض هنا قبل أي تنزيل):
 * - dryRun: تنزيل + استخراج + تحقق + كشف تكرار بالبصمة، من غير أي
 *   كتابة (لا staging ولا حالة ملف ولا تقدم).
 * - غير dry: نفس الخط ويدخل staging بس (مش question_bank) مع عدّ
 *   قبل/بعد؛ إعادة التشغيل idempotent بالبصمات.
 */
export async function processSingleFileTest(
  file: IngestionFile,
  options: { dryRun: boolean }
): Promise<SingleFileTestResult> {
  if (!isServable(file.rights_status)) {
    throw new Error(
      `الملف «${file.name}» حقوقه ${file.rights_status}: الاختبار للرسمي/الداخلي/المرخّص الموثّق بس، والتجاري/المجهول ما بيتنزّلش.`
    );
  }
  const stagingBefore = await stagingRowCount();
  const counters: AnswerCounters = { source: 0, ai: 0 };
  const realStore = makeStore(file, counters);
  const dryStore: IngestionStore = {
    getProgress: async () => null,
    saveProgress: async () => undefined,
    findByFingerprint: realStore.findByFingerprint,
    insertStaging: async (row) => {
      const existing = await findLinkByFingerprint(row.fingerprint);
      if (existing?.staging_id) return { id: existing.staging_id, duplicate: true };
      return { id: `dry-run:${row.fingerprint.slice(0, 12)}`, duplicate: false };
    },
    linkDuplicateSource: async () => undefined,
  };

  const pipelineFile = await toPipelineFile(file);
  const outcome = await processFile(pipelineFile, {
    store: options.dryRun ? dryStore : realStore,
  });
  const stagingAfter = await stagingRowCount();
  await addLog({
    level: outcome.state === "failed" ? "error" : "info",
    fileId: file.id,
    message: `اختبار ملف واحد (${options.dryRun ? "dry-run من غير كتابة" : "إدخال staging"}) «${file.name}»: ${outcome.state} — ${options.dryRun ? "كان هيدخل" : "دخل"} ${outcome.stored}، مكرر ${outcome.duplicates}، مراجعة ${outcome.needsReview}، staging قبل ${stagingBefore ?? "؟"} بعد ${stagingAfter ?? "؟"}.`,
    meta: { dryRun: options.dryRun, stagingBefore, stagingAfter },
  }).catch(() => undefined);
  return {
    dryRun: options.dryRun,
    fileId: file.id,
    fileName: file.name,
    rightsStatus: file.rights_status,
    state: outcome.state,
    wouldStore: outcome.stored,
    duplicates: outcome.duplicates,
    needsReview: outcome.needsReview,
    stagingBefore,
    stagingAfter,
    reason: outcome.reason,
  };
}
