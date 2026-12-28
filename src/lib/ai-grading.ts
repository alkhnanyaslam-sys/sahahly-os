import { createAdminClient } from "@/lib/supabase/server";
import {
  fetchAsInlineFile,
  gradeSubmission,
  type InlineFile,
} from "@/lib/gemini";
import { getMarkSchemeText } from "@/lib/mark-scheme-cache";
import { getPaperTranscript } from "@/lib/handwriting";
import { dailyGradingLimit } from "@/lib/plan-limits";
import { teacherPlanFor } from "@/lib/teacher-plan";
import { allowRequest } from "@/lib/rate-limit";
import type { AiRubric } from "@/types/database";
import { teacherSubjectLabel } from "@/lib/teacher-subject-lock-core";

const SIGNED_URL_TTL_SECONDS = 60 * 10;

/**
 * يستخرج اسم الحاوية والمسار من قيمة مخزّنة.
 * القيمة قد تكون مسارًا مباشرًا داخل الحاوية (path) أو رابط Supabase كاملًا.
 */
function resolveStoragePath(
  value: string,
  defaultBucket: string
): { bucket: string; path: string } {
  const marker = "/storage/v1/object/";
  const index = value.indexOf(marker);
  if (index === -1) {
    return { bucket: defaultBucket, path: value.replace(/^\/+/, "") };
  }

  const rest = value.slice(index + marker.length).split("?")[0] ?? "";
  const segments = rest.split("/").filter(Boolean);
  const first = segments[0];
  if (first === "public" || first === "sign" || first === "authenticated") {
    segments.shift();
  }
  const bucket = segments.shift() ?? defaultBucket;
  return { bucket, path: decodeURIComponent(segments.join("/")) };
}

async function downloadFromStorage(
  value: string,
  defaultBucket: string
): Promise<InlineFile> {
  const admin = createAdminClient();
  const { bucket, path } = resolveStoragePath(value, defaultBucket);

  const { data, error } = await admin.storage
    .from(bucket)
    .createSignedUrl(path, SIGNED_URL_TTL_SECONDS);

  if (error || !data?.signedUrl) {
    throw new Error(`تعذر الوصول إلى الملف ${path}: ${error?.message ?? "غير معروف"}`);
  }

  return fetchAsInlineFile(data.signedUrl);
}

export interface RunAiGradingResult {
  ok: boolean;
  submissionId: string;
  aiScore?: number;
  questionsCount?: number;
  /** حالة كاش نموذج الإجابة: hit يعني النص كان متخزن، miss يعني اتقرا دلوقتي. */
  markSchemeCache?: "hit" | "miss" | "none";
  /** سبب تعذر الكاش، لو حصل — بيظهر في رد الـAPI عشان الفشل يبان مش يتخفي. */
  markSchemeCacheError?: string;
  /** حالة نقل ورقة الطالب إلى نص: hit يعني النص كان متخزن، miss يعني اتنقل دلوقتي. */
  paperTranscript?: "hit" | "miss" | "failed";
  /** سبب تعذر النقل، لو حصل. */
  paperTranscriptError?: string;
  /** النص اللي اتصحح عليه فعلاً — للعرض والمراجعة. */
  paperTranscriptText?: string | null;
  /** درجات كل سؤال — بتستخدمها أدوات التشخيص ومقارنة الموديلات. */
  questions?: Array<{
    question_number: number;
    awarded_mark: number;
    max_mark: number;
    is_correct: boolean;
    ai_comment: string | null;
  }>;
  error?: string;
}

/**
 * يشغّل التصحيح الآلي لتسليم واحد بالكامل:
 * 1) يجلب بيانات التسليم والامتحان والطالب.
 * 2) يحمّل صور الطالب ونموذج الإجابة.
 * 3) يرسلها إلى Gemini ويخزّن نتيجة كل سؤال في question_grades.
 * 4) يحدّث حالة التسليم إلى needs_review.
 *
 * يعمل بصلاحيات الخدمة، لذلك يجب استدعاؤه من السيرفر فقط بعد التحقق من الطلب.
 */
export async function runAiGrading(
  submissionId: string,
  options: { model?: string; useMarkSchemeCache?: boolean } = {}
): Promise<RunAiGradingResult> {
  const admin = createAdminClient();

  try {
    const { data: submission, error: submissionError } = await admin
      .from("submissions")
      .select("id, assessment_id, student_id, raw_files_urls, status")
      .eq("id", submissionId)
      .maybeSingle();

    if (submissionError || !submission) {
      throw new Error("مفيش تسليم بالبيانات دي.");
    }

    if (submission.status !== "pending_ai") {
      return {
        ok: false,
        submissionId,
        error: "التسليم ده مش مستني تصحيح آلي.",
      };
    }

    const { data: assessment, error: assessmentError } = await admin
      .from("assessments")
      .select("id, teacher_id, total_marks, mark_scheme_url, ai_rubric")
      .eq("id", submission.assessment_id)
      .maybeSingle();

    if (assessmentError || !assessment) {
      throw new Error("لم يتم العثور على الامتحان المرتبط بالتسليم.");
    }

    const { data: teacher } = await admin
      .from("teachers")
      .select("subject")
      .eq("id", assessment.teacher_id)
      .maybeSingle();

    // مادة التصحيح من سجل المدرس نفسه وباسمها القانوني («فيزياء» →
    // «الفيزياء»)، ومفيش أي مادة جاية من العميل تدخل البرومبت.
    const gradingSubject = teacherSubjectLabel(teacher?.subject ?? "") || undefined;

    const fileRefs = Array.isArray(submission.raw_files_urls)
      ? submission.raw_files_urls.filter(
          (item): item is string => typeof item === "string" && item.length > 0
        )
      : [];

    if (fileRefs.length === 0) {
      throw new Error("لا توجد صور مرفوعة لهذا التسليم.");
    }

    // دفاع أخير قبل التحميل المتوازي والإرسال للموديل: تسليم قديم أو
    // متلاعب فيه بعدد صفحات ضخم بيروح مراجعة يدوية بدل ما يتحمّل كله
    // في الذاكرة ويتبعت base64 في طلب واحد. الحد الجديد عند الرفع
    // أصغر من كده أصلًا (20–40 صفحة للتسليم كله).
    if (fileRefs.length > 40) {
      await admin
        .from("submissions")
        .update({
          status: "needs_review",
          ai_score: null,
          final_score: null,
          ai_feedback_summary: `التسليم فيه ${fileRefs.length} ملف، فوق حد التصحيح الآلي. راجع الورقة يدويًا.`,
        })
        .eq("id", submissionId);
      return {
        ok: true,
        submissionId,
        questionsCount: 0,
        markSchemeCache: "none",
        paperTranscript: "failed",
        paperTranscriptError: "عدد ملفات التسليم فوق حد التصحيح الآلي.",
        paperTranscriptText: null,
        questions: [],
      };
    }

    const studentPages = await Promise.all(
      fileRefs.map((ref) => downloadFromStorage(ref, "raw-submissions"))
    );

    // حماية: واجب من غير نموذج إجابة مايتصححش آليًا أبدًا. الدرجة بتتساب فاضية
    // والتسليم بيروح للمراجعة اليدوية، بدل ما الموديل يخمّن ويطلع 40 من 40.
    if (!assessment.mark_scheme_url && !assessment.ai_rubric) {
      const { error: guardError } = await admin
        .from("submissions")
        .update({
          status: "needs_review",
          ai_score: null,
          final_score: null,
          ai_feedback_summary: "الواجب مرفوع من غير نموذج إجابة، فمفيش تصحيح آلي. راجع الورقة يدويًا.",
        })
        .eq("id", submissionId);

      if (guardError) {
        throw new Error(`فشل تحديث حالة التسليم: ${guardError.message}`);
      }

      return {
        ok: true,
        submissionId,
        aiScore: undefined,
        questionsCount: 0,
        markSchemeCache: "none",
        paperTranscript: "failed",
        paperTranscriptError: "مفيش نموذج إجابة للواجب، فالتصحيح الآلي اتوقف.",
        paperTranscriptText: null,
        questions: [],
      };
    }

    const markScheme = assessment.mark_scheme_url
      ? await downloadFromStorage(assessment.mark_scheme_url, "mark-schemes")
      : null;

    // نموذج الإجابة بيتقرا مرة واحدة لكل امتحان، والباقي بيصحح على النص المستخرج.
    // التشخيص بيقدر يطفي الكاش عشان نفصل غلط النقل عن غلط البرومبت.
    const cachedScheme =
      options.useMarkSchemeCache === false
        ? { text: null, status: "none" as const }
        : await getMarkSchemeText({
            teacherId: assessment.teacher_id,
            assessmentId: assessment.id,
            file: markScheme,
            subject: gradingSubject,
          });

    // الحد اليومي للتصحيح الآلي: بيحمي الميزانية من دفعة واحدة كبيرة.
    // الورقة اللي بتتوقف بتروح مراجعة يدوية بدرجة فاضية — مش بتضيع.
    {
      const { plan: effectivePlan } = await teacherPlanFor(assessment.teacher_id);
      const dailyCap = dailyGradingLimit(effectivePlan);

      if (dailyCap !== null) {
        const allowed = await allowRequest(
          "ai-grade-daily",
          assessment.teacher_id,
          86_400,
          dailyCap
        );

        if (!allowed) {
          const { error: capError } = await admin
            .from("submissions")
            .update({
              status: "needs_review",
              ai_score: null,
              final_score: null,
              ai_feedback_summary: `وصلنا حد التصحيح الآلي اليومي (${dailyCap} ورقة). الورقة مستنية مراجعة يدوية، وهتتصحح آليًا تاني بكرة.`,
            })
            .eq("id", submissionId);

          if (capError) {
            throw new Error(`فشل تحديث حالة التسليم: ${capError.message}`);
          }

          return {
            ok: true,
            submissionId,
            aiScore: undefined,
            questionsCount: 0,
            markSchemeCache: "none",
            paperTranscript: "failed",
            paperTranscriptError: `الحد اليومي للتصحيح الآلي (${dailyCap}) خلص.`,
            paperTranscriptText: null,
            questions: [],
          };
        }
      }
    }

    // خطوة النقل: ورقة الطالب بتتحول نص مرة واحدة، والتصحيح بيحكم على النص ده.
    const transcript = await getPaperTranscript({
      teacherId: assessment.teacher_id,
      submissionId,
      pages: studentPages,
    });

    const result = await gradeSubmission({
      studentPages,
      studentPagesText: transcript.transcript?.text ?? null,
      markScheme: cachedScheme.text ? null : markScheme,
      markSchemeText: cachedScheme.text,
      rubric: (assessment.ai_rubric as AiRubric | null) ?? null,
      totalMarks: assessment.total_marks,
      subject: gradingSubject,
      model: options.model,
    });

    await admin
      .from("question_grades")
      .delete()
      .eq("submission_id", submissionId);

    const rows = result.questions.map((q) => ({
      submission_id: submissionId,
      question_number: q.question_number,
      topic_tag: q.topic_tag || null,
      max_mark: q.max_mark,
      awarded_mark: q.awarded_mark,
      is_correct: q.is_correct,
      ai_comment: q.ai_comment || null,
      bounding_box: q.bounding_box,
      page_index: q.page_index,
    }));

    const { error: insertError } = await admin
      .from("question_grades")
      .insert(rows);

    if (insertError) {
      throw new Error(`فشل حفظ درجات الأسئلة: ${insertError.message}`);
    }

    const rawScore = rows.reduce((sum, row) => sum + row.awarded_mark, 0);
    const aiScore = Math.min(
      Math.round(rawScore * 100) / 100,
      assessment.total_marks
    );

    const { error: updateError } = await admin
      .from("submissions")
      .update({
        status: "needs_review",
        ai_score: aiScore,
        final_score: aiScore,
        ai_feedback_summary: result.feedback_summary || null,
      })
      .eq("id", submissionId);

    if (updateError) {
      throw new Error(`فشل تحديث حالة التسليم: ${updateError.message}`);
    }

    return {
      ok: true,
      submissionId,
      aiScore,
      questionsCount: rows.length,
      markSchemeCache: cachedScheme.status,
      markSchemeCacheError: cachedScheme.error,
      paperTranscript: transcript.status,
      paperTranscriptError: transcript.error,
      paperTranscriptText: transcript.transcript?.text ?? null,
      questions: rows.map((row) => ({
        question_number: row.question_number,
        awarded_mark: row.awarded_mark,
        max_mark: row.max_mark,
        is_correct: row.is_correct,
        ai_comment: row.ai_comment,
      })),
    };
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "خطأ غير معروف أثناء التصحيح.";
    return { ok: false, submissionId, error: message };
  }
}
