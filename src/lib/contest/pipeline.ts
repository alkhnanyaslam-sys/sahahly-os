import { contestDb } from "./db";
import { classifyDocument, assessQuality, summarizeDocument, isTextUsable } from "./ai";
import { generateContestQuiz } from "./quiz";
import type { JobRow, UploadRow } from "./types";

/**
 * خط المعالجة: من ملف مرفوع إلى نص، ثم تصنيف، ثم جودة، ثم (بعد الاعتماد)
 * ملخص وأسئلة.
 *
 * كل مرحلة بتقرا حالة الصف وتكتب نتيجتها فيه، فإعادة التشغيل بتكمل من آخر
 * مرحلة نجحت بدل ما تبدأ من الأول. والمخرجات بتتكتب بـ upsert على
 * (upload_id, kind)، فتوليد تاني بيحدّث نفس الصف مش بيعمل نسخة تانية.
 */

const BUCKET = "contest-files";
/** حد الإرسال المضمّن للموديل: أكبر من كده الملف محتاج تقطيع صفحات. */
const MAX_INLINE_BYTES = 15 * 1024 * 1024;

export interface StageResult {
  stage: string;
  ok: boolean;
  detail: string;
}

async function loadUpload(uploadId: string): Promise<UploadRow | null> {
  const db = contestDb();
  const { data } = await db.from<UploadRow>("contest_uploads").select("*").eq("id", uploadId).maybeSingle();
  return data ?? null;
}

/**
 * قراءة ملف إلى نص، بلا قاعدة بيانات. نفس الدالة بتخدم الصف في قاعدة
 * البيانات والاختبار المباشر على ملف واحد، عشان اللي يتجرّب هو اللي بيشتغل.
 */
export async function readDocument(file: { mimeType: string; buffer: Buffer }): Promise<{
  ok: boolean;
  text: string;
  pages: unknown;
  detail: string;
}> {
  if (file.buffer.byteLength > MAX_INLINE_BYTES) {
    return { ok: false, text: "", pages: null, detail: "الملف أكبر من حد القراءة المباشرة." };
  }
  const { transcribeStudentPaper } = await import("@/lib/gemini");
  try {
    const read = await transcribeStudentPaper([
      { mimeType: file.mimeType, base64: file.buffer.toString("base64") },
    ]);
    const text = read.text ?? "";
    if (!isTextUsable(text)) {
      return { ok: false, text, pages: read.pages ?? null, detail: "النص المستخرج قليل: الملف يتحول لمراجعة بشرية." };
    }
    return { ok: true, text, pages: read.pages ?? null, detail: `${text.length} حرفًا` };
  } catch (error) {
    return {
      ok: false,
      text: "",
      pages: null,
      detail: error instanceof Error ? error.message.slice(0, 200) : "فشل استخراج.",
    };
  }
}

/** استخراج النص: الملف بيتقرا مرة واحدة، والنص بيتخزن على الصف. */
export async function extractText(uploadId: string): Promise<StageResult> {
  const db = contestDb();
  const upload = await loadUpload(uploadId);
  if (!upload) return { stage: "extract", ok: false, detail: "الملف مش موجود." };

  if (upload.text_state === "ok" && upload.extracted_text) {
    return { stage: "extract", ok: true, detail: "النص موجود من قبل." };
  }

  const { data: blob, error } = await db.storage.from(BUCKET).download(upload.storage_path);
  if (error || !blob) {
    await db.from("contest_uploads").update({ text_state: "failed", processing_status: "failed" }).eq("id", upload.id);
    return { stage: "extract", ok: false, detail: "الملف ما اتحملش من التخزين." };
  }

  const buffer = Buffer.from(await blob.arrayBuffer());
  if (buffer.byteLength > MAX_INLINE_BYTES) {
    await db.from("contest_uploads").update({ text_state: "failed" }).eq("id", upload.id);
    return { stage: "extract", ok: false, detail: "الملف أكبر من حد القراءة المباشرة." };
  }

  const read = await readDocument({ mimeType: upload.mime_type, buffer });
  const text = read.text;
  const pages = read.pages;

  if (!read.ok) {
    await db
      .from("contest_uploads")
      .update({
        text_state: "failed",
        processing_status: "failed",
        rejection_reason: "تعذر قراءة الملف. جرّب نسخة أوضح.",
      })
      .eq("id", upload.id);
    return { stage: "extract", ok: false, detail: read.detail };
  }

  if (!isTextUsable(text)) {
    await db
      .from("contest_uploads")
      .update({
        text_state: "scanned",
        extracted_text: text.slice(0, 20000),
        processing_status: "processed",
        review_status: "needs_review",
        rejection_reason: "الملف مقروء بصعوبة: النص المستخرج قليل جدًا.",
      })
      .eq("id", upload.id);
    return { stage: "extract", ok: false, detail: "النص المستخرج قليل: الملف يتحول لمراجعة بشرية." };
  }

  await db
    .from("contest_uploads")
    .update({
      text_state: "ok",
      extracted_text: text.slice(0, 60000),
      extracted_pages: pages as Record<string, unknown> | null,
      extracted_chars: text.length,
      extracted_at: new Date().toISOString(),
      processing_status: "processing",
    })
    .eq("id", upload.id);

  return { stage: "extract", ok: true, detail: `${text.length} حرفًا من ${upload.original_filename}.` };
}

export async function classifyUpload(uploadId: string): Promise<StageResult> {
  const db = contestDb();
  const upload = await loadUpload(uploadId);
  if (!upload?.extracted_text) return { stage: "classify", ok: false, detail: "مفيش نص مستخرج." };

  try {
    const classification = await classifyDocument({ text: upload.extracted_text });
    await db
      .from("contest_uploads")
      .update({
        detected_subject: classification.subject,
        detected_chapter: classification.chapter,
        detected_lesson: classification.lesson,
        classification: classification as unknown as Record<string, unknown>,
        review_status: classification.needs_human_review ? "needs_review" : upload.review_status,
      })
      .eq("id", upload.id);
    return {
      stage: "classify",
      ok: true,
      detail: `${classification.subject ?? "بلا مادة"} · ثقة ${Math.round(classification.confidence * 100)}%`,
    };
  } catch (error) {
    return { stage: "classify", ok: false, detail: error instanceof Error ? error.message.slice(0, 200) : "فشل تصنيف." };
  }
}

export async function assessUploadQuality(uploadId: string): Promise<StageResult> {
  const db = contestDb();
  const upload = await loadUpload(uploadId);
  if (!upload?.extracted_text) return { stage: "quality", ok: false, detail: "مفيش نص مستخرج." };

  try {
    const quality = await assessQuality({ text: upload.extracted_text });
    const merged = {
      ...(upload.classification ?? {}),
      quality,
    };
    await db
      .from("contest_uploads")
      .update({
        quality_score: Math.round(quality.quality_score),
        classification: merged as Record<string, unknown>,
        processing_status: "processed",
        review_status: quality.needs_human_review ? "needs_review" : upload.review_status,
      })
      .eq("id", upload.id);
    return { stage: "quality", ok: true, detail: `جودة ${Math.round(quality.quality_score)} من 100` };
  } catch (error) {
    return { stage: "quality", ok: false, detail: error instanceof Error ? error.message.slice(0, 200) : "فشل تقييم." };
  }
}

export async function summarizeUpload(uploadId: string): Promise<StageResult> {
  const db = contestDb();
  const upload = await loadUpload(uploadId);
  if (!upload?.extracted_text) return { stage: "summary", ok: false, detail: "مفيش نص مستخرج." };
  if (upload.review_status !== "approved") {
    return { stage: "summary", ok: false, detail: "الملف مش معتمد بعد." };
  }

  try {
    const result = await summarizeDocument({ text: upload.extracted_text, subject: upload.detected_subject });
    await db.from("contest_generated").upsert(
      {
        upload_id: upload.id,
        kind: "summary",
        content: result.summary as unknown as Record<string, unknown>,
        verified_count: result.verified,
        dropped_count: result.dropped,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "upload_id,kind" }
    );
    return {
      stage: "summary",
      ok: true,
      detail: `${result.summary.sections.length} قسمًا، اقتباسات متحققة ${result.verified}، مسقوطة ${result.dropped}`,
    };
  } catch (error) {
    return { stage: "summary", ok: false, detail: error instanceof Error ? error.message.slice(0, 200) : "فشل ملخص." };
  }
}

export async function generateQuizForUpload(uploadId: string): Promise<StageResult> {
  const db = contestDb();
  const upload = await loadUpload(uploadId);
  if (!upload?.extracted_text) return { stage: "quiz", ok: false, detail: "مفيش نص مستخرج." };
  if (upload.review_status !== "approved") {
    return { stage: "quiz", ok: false, detail: "الأسئلة بتتولد بعد الاعتماد فقط." };
  }

  try {
    const result = await generateContestQuiz({
      text: upload.extracted_text,
      subject: upload.detected_subject,
      chapter: upload.detected_chapter,
      lesson: upload.detected_lesson,
      qualityScore: upload.quality_score,
    });

    await db.from("contest_generated").upsert(
      {
        upload_id: upload.id,
        kind: "quiz",
        content: { questions: result.questions, dropped: result.dropped, requested: result.requested } as unknown as Record<string, unknown>,
        verified_count: result.questions.length,
        dropped_count: result.dropped.length,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "upload_id,kind" }
    );

    // العدّ على مستوى السؤال: الأسئلة الموجودة في بنك المنصة أو المرفوعة قبل
    // كده في نفس المسابقة ما بتتحسبش. الجايزة على الجديد، مش على الملف.
    let newQuestions = 0;
    try {
      const { data } = await db.rpc<number>("contest_register_new_questions", {
        p_participant_id: upload.participant_id,
        p_upload_id: upload.id,
        p_questions: result.questions.map((question) => question.stem),
      });
      newQuestions = typeof data === "number" ? data : 0;
    } catch (error) {
      console.error(
        "[contest] new-question count failed:",
        error instanceof Error ? error.message : String(error)
      );
    }

    return {
      stage: "quiz",
      ok: true,
      detail: `${result.questions.length} سؤالًا مقبولًا من ${result.requested} مطلوب، ${result.dropped.length} مرفوضًا، ${newQuestions} جديدًا`,
    };
  } catch (error) {
    return { stage: "quiz", ok: false, detail: error instanceof Error ? error.message.slice(0, 200) : "فشل توليد أسئلة." };
  }
}

/** منفّذ المهمة الواحدة: بيترجم نوع المهمة لمرحلة. */
export async function runJob(job: JobRow): Promise<StageResult> {
  switch (job.job_type) {
    case "extract":
      return extractText(job.upload_id);
    case "classify":
      return classifyUpload(job.upload_id);
    case "quality":
      return assessUploadQuality(job.upload_id);
    case "summary":
      return summarizeUpload(job.upload_id);
    case "quiz":
      return generateQuizForUpload(job.upload_id);
    case "fingerprint":
      return { stage: "fingerprint", ok: true, detail: "البصمة اتحسبت وقت الرفع." };
    case "validate":
      return { stage: "validate", ok: true, detail: "التحقق اتعمل وقت الرفع." };
    default:
      return { stage: job.job_type, ok: true, detail: "مهمة بلا منفّذ بعد." };
  }
}
