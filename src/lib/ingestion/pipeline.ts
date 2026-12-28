import {
  chunkPages,
  chunkText,
  extractChunk,
  linkAnswerKey,
  parseAnswerKeyText,
  type DocumentChunk,
  type ExtractedQuestion,
} from "./extract";
import { solveQuestion, type SolveOutcome } from "./solve";
import { validateBatch, type ValidationIssue } from "./validate";
import { questionFingerprint } from "./dedup";
import { isAiGlobalDailyCapError } from "../ai-global-cap-policy";

/**
 * خط معالجة ملف واحد أو طابور ملفات: حقوق أولًا، ثم استخراج بأجزاء مع
 * حفظ تقدم، حل/تحقق، وإدخال idempotent في question_staging.
 *
 * عقد الدمج (وكيل rights/store/drive/types): الواجهات هنا محلية وموثقة
 * عشان الملف يشتغل ويتختبر قبل ما ملفات الوكيل التاني تخلص. عند الدمج:
 * - RightsDecision بتتغذى من rights.ts بدل ما تتبني يدويًا.
 * - IngestionStore بيتنفذ في store.ts على Supabase (question_staging).
 * - الترقية من staging للبنك بتعدي على load-gate (checkLoadRow) زي
 *   gate_rows.py، ومش من هنا: الخط ده عمره ما بيكتب في question_bank
 *   مباشرة، وعمره ما بيحذف أو يستبدل صف معتمد.
 *
 * قاعدة الحقوق الملزمة: رسمي/داخلي/مرخّص موثق بس اللي يُستخرج للخدمة.
 * التجاري غير الموثق أو المجهول بيتحجز NEEDS_REVIEW من غير استخراج نصوصه
 * للنشر — البوابة قبل أي نداء نموذج، مش بعده.
 */

export type RightsStatus =
  | "official" // مصدر رسمي (وزارة)
  | "internal" // محتوى داخلي مملوك
  | "licensed_documented" // ترخيص موثق
  | "commercial_undocumented" // تجاري من غير توثيق ترخيص
  | "unknown";

export interface RightsDecision {
  status: RightsStatus;
  /** سند القرار: رابط/مرجع ترخيص أو وصف المصدر الرسمي. */
  basis: string | null;
}

export function rightsCleared(rights: RightsDecision): boolean {
  if (rights.status === "official" || rights.status === "internal") return true;
  if (rights.status === "licensed_documented") return Boolean(rights.basis?.trim());
  return false;
}

export function rightsBlockReason(rights: RightsDecision): string {
  if (rights.status === "licensed_documented" && !rights.basis?.trim()) {
    return "ترخيص مدّعى من غير سند موثق، الملف محجوز NEEDS_REVIEW لحد ما يتوثق";
  }
  if (rights.status === "commercial_undocumented") {
    return "مصدر تجاري غير موثق الترخيص، الملف محجوز NEEDS_REVIEW ومفيش استخراج لنصوصه للنشر";
  }
  return "حقوق المصدر مجهولة، الملف محجوز NEEDS_REVIEW لحد ما تتحدد";
}

/** حالات الملف العشر في الخط. */
export type FileState =
  | "queued"
  | "checking_rights"
  | "extracting"
  | "solving"
  | "validating"
  | "storing"
  | "completed"
  | "partial"
  | "needs_review"
  | "failed";

export interface IngestionFile {
  id: string;
  name: string;
  kind: "text" | "pdf_text" | "pdf_scanned" | "image";
  /** نص المستند (kind=text). */
  text?: string;
  /** صفحات نصية مستخرجة من PDF (kind=pdf_text). */
  pages?: { page: number; text: string }[];
  /** ملف بصري (kind=pdf_scanned|image). */
  mimeType?: string;
  base64?: string;
  rights: RightsDecision;
  hints?: { subject?: string | null; grade?: string | null; term?: string | null };
  /** مفتاح إجابات نصي من نهاية الكتاب/ملف منفصل، لو موجود. */
  answerKeyText?: string | null;
}

/** صف جاهز لـquestion_staging + حقول الخط الإضافية اللي store بيوزعها. */
export interface StagingRow {
  subject: string;
  level: string | null;
  stage: string | null;
  lesson_key: string | null;
  question: string;
  options: string[];
  answer: string | null;
  has_figure: boolean;
  source_file: string;
  source_page: number | null;
  status: "ready" | "needs_review" | "needs_answer";
  note: string | null;
  printed_number: string | null;
  /** حقول خط المعالجة: بصمة منع التكرار ومصدر الإجابة وحالة البنك المقترحة. */
  fingerprint: string;
  answer_origin: ExtractedQuestion["answerOrigin"];
  answer_status: "official" | "published_third_party" | "derived" | "missing";
  correct_index: number | null;
  explanation: string | null;
  type: string;
  figure_ref: string | null;
  passage_ref: string | null;
  passage_text: string | null;
  unit: string | null;
  lesson: string | null;
  term: string | null;
  grade: string | null;
  difficulty: string | null;
  idempotency_key: string;
}

export interface FileProgress {
  fileId: string;
  state: FileState;
  /** أول جزء لسه ما اتعالجش. الاستكمال بيبدأ من هنا. */
  nextChunkIndex: number;
  totalChunks: number;
  stored: number;
  duplicates: number;
  needsReview: number;
  lastError: string | null;
}

/**
 * واجهة التخزين اللي الخط محتاجها. التنفيذ في store.ts (وكيل آخر).
 * كل عملية كتابة idempotent: إعادة نفس النداء بنفس المفتاح ما تعملش صف تاني
 * وما تستبدلش صف معتمد.
 */
export interface IngestionStore {
  getProgress(fileId: string): Promise<FileProgress | null>;
  saveProgress(progress: FileProgress): Promise<void>;
  /** صف موجود بنفس البصمة (staging أو bank) إن وُجد. */
  findByFingerprint(fingerprint: string): Promise<{ id: string } | null>;
  /** إدخال صف staging. duplicate يعني المفتاح/البصمة موجودين أصلًا. */
  insertStaging(row: StagingRow): Promise<{ id: string; duplicate: boolean }>;
  /** ربط مكرر بمصدر جديد من غير صف جديد ومن غير لمس الأصل. */
  linkDuplicateSource(existingId: string, source: {
    fileId: string;
    fileName: string;
    page: number | null;
    printedNumber: string | null;
  }): Promise<void>;
}

export interface PipelineLimits {
  maxChunksPerRun?: number;
  /** أقصى حروف للجزء النصي الواحد عند التقسيم. */
  maxCharsPerChunk?: number;
  maxQuestionsPerFile?: number;
  /** سقف توكنز تقديري للملف (حروف/4 للنص، تقدير ثابت للبصري). */
  maxEstimatedTokens?: number;
  maxRetriesPerChunk?: number;
  retryDelayMs?: number;
}

export interface PipelineDeps {
  store: IngestionStore;
  extractChunkFn?: typeof extractChunk;
  solveFn?: typeof solveQuestion;
  sleep?: (ms: number) => Promise<void>;
  limits?: PipelineLimits;
}

export interface ProcessFileResult {
  fileId: string;
  state: FileState;
  reason: string | null;
  chunksTotal: number;
  chunksProcessed: number;
  stored: number;
  duplicates: number;
  needsReview: number;
  conflicts: string[];
  estimatedTokens: number;
}

function buildChunks(file: IngestionFile, maxCharsPerChunk?: number): DocumentChunk[] {
  if (file.kind === "text") return chunkText(file.text ?? "", { maxChars: maxCharsPerChunk });
  if (file.kind === "pdf_text") return chunkPages(file.pages ?? [], { maxChars: maxCharsPerChunk });
  if ((file.kind === "pdf_scanned" || file.kind === "image") && file.base64 && file.mimeType) {
    return [
      {
        index: 0,
        kind: file.kind === "image" ? "image" : "pdf",
        mimeType: file.mimeType,
        base64: file.base64,
        pageStart: null,
        pageEnd: null,
      },
    ];
  }
  return [];
}

function estimateTokens(chunk: DocumentChunk): number {
  if (chunk.kind === "text") return Math.ceil((chunk.text ?? "").length / 4);
  // تقدير بصري ثابت للجزء: الحارس هنا سقف دفعات، مش محاسبة دقيقة.
  return 4000;
}

function answerStatusFor(origin: ExtractedQuestion["answerOrigin"]): StagingRow["answer_status"] {
  if (origin === "official_key") return "official";
  if (origin === "book_key" || origin === "answer_file") return "published_third_party";
  if (origin === "ai_generated") return "derived";
  return "missing";
}

export function toStagingRow(
  file: IngestionFile,
  q: ExtractedQuestion,
  status: StagingRow["status"],
  note: string | null
): StagingRow {
  const fingerprint = questionFingerprint({
    question: q.question,
    options: q.options,
    type: q.type,
    figureRef: q.figureRef,
    passageRef: q.passageRef,
  });
  return {
    // question_staging.subject NOT NULL: غياب المادة بيتحجز مراجعة بمادة
    // مؤقتة صريحة، مش بيخترع مادة.
    subject: q.subject ?? file.hints?.subject ?? "غير محدد",
    level: q.difficulty,
    stage: q.grade ?? file.hints?.grade ?? null,
    lesson_key: q.lesson,
    question: q.question,
    options: q.options,
    answer: q.answerText,
    has_figure: Boolean(q.figureRef),
    source_file: file.name,
    source_page: q.page,
    status,
    note,
    printed_number: q.printedNumber,
    fingerprint,
    answer_origin: q.answerOrigin,
    answer_status: answerStatusFor(q.answerOrigin),
    correct_index: q.correctIndex,
    explanation: q.explanation,
    type: q.type,
    figure_ref: q.figureRef,
    passage_ref: q.passageRef,
    passage_text: q.passageText,
    unit: q.unit,
    lesson: q.lesson,
    term: q.term ?? file.hints?.term ?? null,
    grade: q.grade ?? file.hints?.grade ?? null,
    difficulty: q.difficulty,
    idempotency_key: `${file.id}:${fingerprint}`,
  };
}

async function withRetries<T>(
  fn: () => Promise<T>,
  maxRetries: number,
  delayMs: number,
  sleep: (ms: number) => Promise<void>
): Promise<T> {
  let lastError: unknown = null;
  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    try {
      return await fn();
    } catch (error) {
      lastError = error;
      const message = error instanceof Error ? error.message : String(error);
      // أخطاء مش هتتصلح بإعادة: حقوق، مفتاح غايب، JSON تالف من المصدر،
      // وبلوغ سقف الإنفاق اليومي (الإعادة بكره، والتقدم محفوظ للاستئناف).
      if (isAiGlobalDailyCapError(error)) throw error;
      if (/rights_not_cleared|GEMINI_API_KEY|ليس JSON/.test(message)) throw error;
      if (attempt < maxRetries) await sleep(delayMs * (attempt + 1));
    }
  }
  throw lastError ?? new Error("فشل بعد إعادة المحاولات");
}

/**
 * معالجة ملف واحد من أوله أو من آخر جزء محفوظ.
 * فشل جزء بيوقف الملف عند الجزء ده (partial/failed) والتقدم محفوظ،
 * فإعادة التشغيل بتكمل من نفس النقطة ومبتعيدش اللي اتخزن.
 */
export async function processFile(
  file: IngestionFile,
  deps: PipelineDeps
): Promise<ProcessFileResult> {
  const limits = deps.limits ?? {};
  const sleep = deps.sleep ?? ((ms: number) => new Promise((r) => setTimeout(r, ms)));
  const extract = deps.extractChunkFn ?? extractChunk;
  const solve = deps.solveFn ?? solveQuestion;
  const result: ProcessFileResult = {
    fileId: file.id,
    state: "queued",
    reason: null,
    chunksTotal: 0,
    chunksProcessed: 0,
    stored: 0,
    duplicates: 0,
    needsReview: 0,
    conflicts: [],
    estimatedTokens: 0,
  };

  const save = async (state: FileState, nextChunkIndex: number, lastError: string | null) => {
    result.state = state;
    await deps.store.saveProgress({
      fileId: file.id,
      state,
      nextChunkIndex,
      totalChunks: result.chunksTotal,
      stored: result.stored,
      duplicates: result.duplicates,
      needsReview: result.needsReview,
      lastError,
    });
  };

  // 1) الحقوق أولًا، قبل أي تقسيم أو نداء نموذج.
  result.state = "checking_rights";
  if (!rightsCleared(file.rights)) {
    result.reason = rightsBlockReason(file.rights);
    await save("needs_review", 0, result.reason);
    return result;
  }

  const chunks = buildChunks(file, limits.maxCharsPerChunk);
  result.chunksTotal = chunks.length;
  if (chunks.length === 0) {
    result.reason = "الملف مفيهوش محتوى قابل للمعالجة (نص/صفحات/ملف بصري غايب)";
    await save("failed", 0, result.reason);
    return result;
  }

  const prior = await deps.store.getProgress(file.id);
  let startIndex = prior && prior.state !== "completed" ? prior.nextChunkIndex : 0;
  if (startIndex < 0 || startIndex > chunks.length) startIndex = 0;
  result.stored = prior?.stored ?? 0;
  result.duplicates = prior?.duplicates ?? 0;
  result.needsReview = prior?.needsReview ?? 0;

  const answerKey = file.answerKeyText ? parseAnswerKeyText(file.answerKeyText) : [];
  const seenInRun = new Map<string, string>();
  const maxChunks = limits.maxChunksPerRun ?? chunks.length;
  const maxQuestions = limits.maxQuestionsPerFile ?? 5000;
  const maxTokens = limits.maxEstimatedTokens ?? 2_000_000;
  let questionsSeen = 0;

  for (let i = startIndex; i < chunks.length; i += 1) {
    if (result.chunksProcessed >= maxChunks) {
      result.reason = `سقف دفعات التشغيل (${maxChunks} جزء) وصل، والباقي بيكمل في تشغيل تاني`;
      await save("partial", i, null);
      return result;
    }
    const chunk = chunks[i];
    const chunkTokens = estimateTokens(chunk);
    if (result.estimatedTokens + chunkTokens > maxTokens) {
      result.reason = `سقف التوكنز التقديري (${maxTokens}) وصل قبل الجزء ${i}`;
      await save("partial", i, null);
      return result;
    }
    result.estimatedTokens += chunkTokens;

    let extracted: ExtractedQuestion[];
    try {
      await save("extracting", i, null);
      extracted = await withRetries(
        () =>
          extract(chunk, {
            rightsCleared: true,
            hints: { ...file.hints, sourceName: file.name },
          }),
        limits.maxRetriesPerChunk ?? 2,
        limits.retryDelayMs ?? 1000,
        sleep
      );
    } catch (error) {
      result.reason = `الاستخراج فشل في الجزء ${i}: ${error instanceof Error ? error.message : String(error)}`;
      await save(i > startIndex || result.stored > 0 ? "partial" : "failed", i, result.reason);
      return result;
    }

    if (answerKey.length > 0) {
      const linked = linkAnswerKey(extracted, answerKey);
      extracted = linked.questions;
      for (const conflict of linked.conflicts) {
        result.conflicts.push(
          `سؤال ${conflict.printedNumber}: إجابة مطبوعة «${conflict.existing}» ومفتاح خارجي «${conflict.keyAnswer}»، الأصلية محفوظة`
        );
      }
    }

    await save("validating", i, null);
    const verdicts = validateBatch(extracted);

    for (let qi = 0; qi < extracted.length; qi += 1) {
      if (questionsSeen >= maxQuestions) break;
      questionsSeen += 1;
      let q = extracted[qi];
      const verdict = verdicts[qi];
      const issues: ValidationIssue[] = verdict?.issues ?? [];
      let status: StagingRow["status"] = "ready";
      let note: string | null = issues.length
        ? issues.map((x) => `[${x.code}] ${x.message}`).join("؛ ")
        : null;

      if (!verdict?.ok) {
        // سؤال مش صالح شكليًا ما بيتحلش: الحل على سؤال ناقص شكل/قطعة اختراع.
        status = "needs_review";
      } else if (q.answerOrigin === "missing") {
        await save("solving", i, null);
        const outcome: SolveOutcome = await solve(q, {});
        if (outcome.status === "solved") {
          q = outcome.question;
        } else if (outcome.status === "needs_review") {
          status = "needs_review";
          note = [note, outcome.reason].filter(Boolean).join("؛ ");
        }
      }
      if (status === "ready" && q.answerOrigin === "missing") status = "needs_answer";
      if (status === "ready" && !q.subject && !file.hints?.subject) {
        status = "needs_review";
        note = [note, "المادة غير مصنفة، محتاجة تصنيف قبل الخدمة"].filter(Boolean).join("؛ ");
      }

      const row = toStagingRow(file, q, status, note);
      await save("storing", i, null);

      const existingId =
        seenInRun.get(row.fingerprint) ??
        (await deps.store.findByFingerprint(row.fingerprint))?.id ??
        null;
      if (existingId) {
        await deps.store.linkDuplicateSource(existingId, {
          fileId: file.id,
          fileName: file.name,
          page: q.page,
          printedNumber: q.printedNumber,
        });
        result.duplicates += 1;
        continue;
      }
      const inserted = await deps.store.insertStaging(row);
      seenInRun.set(row.fingerprint, inserted.id);
      if (inserted.duplicate) {
        result.duplicates += 1;
      } else {
        result.stored += 1;
        if (status === "needs_review") result.needsReview += 1;
      }
    }

    result.chunksProcessed += 1;
    await save(i + 1 < chunks.length ? "extracting" : "storing", i + 1, null);
  }

  await save("completed", chunks.length, null);
  return result;
}

/** معالجة طابور بالتتابع: فشل ملف ما بيوقفش الباقي، وكل ملف نتيجته لوحده. */
export async function processQueue(
  files: IngestionFile[],
  deps: PipelineDeps
): Promise<ProcessFileResult[]> {
  const results: ProcessFileResult[] = [];
  for (const file of files) {
    try {
      results.push(await processFile(file, deps));
    } catch (error) {
      results.push({
        fileId: file.id,
        state: "failed",
        reason: error instanceof Error ? error.message : String(error),
        chunksTotal: 0,
        chunksProcessed: 0,
        stored: 0,
        duplicates: 0,
        needsReview: 0,
        conflicts: [],
        estimatedTokens: 0,
      });
    }
  }
  return results;
}
