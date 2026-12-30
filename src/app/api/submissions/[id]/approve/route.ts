import { createAdminClient } from "@/lib/supabase/server";
import { authErrorResponse, requireApiAuth } from "@/lib/auth";
import {
  approveSubmissionSchema,
  firstZodError,
  uuidSchema,
} from "@/lib/validation";
import {
  renderGradedPdf,
  type PdfQuestionMark,
  type PdfSourcePage,
} from "@/lib/pdf-grader";
import type { BoundingBox } from "@/types/database";
import { aiErrorMessage, logAiError } from "@/lib/ai-errors";
import { after } from "next/server";
import { sendPushToUsers } from "@/lib/web-push";
import { guardTeacherSubjectRequest } from "@/lib/teacher-subject-lock-server";
import { teacherNotificationTitle } from "@/lib/notification-copy";

export const runtime = "nodejs";
export const maxDuration = 120;

const RAW_BUCKET = "raw-submissions";
const GRADED_BUCKET = "graded-pdfs";

function guessMimeType(path: string): string {
  const lower = path.toLowerCase();
  if (lower.endsWith(".png")) return "image/png";
  if (lower.endsWith(".webp")) return "image/webp";
  if (lower.endsWith(".pdf")) return "application/pdf";
  return "image/jpeg";
}

/**
 * اعتماد تسليم بعد مراجعة المساعد:
 * 1) التحقق من الصلاحية (grading.approve) ومن أن التسليم يتبع نفس المدرس.
 * 2) تطبيق تعديلات الدرجات والتعليقات على question_grades.
 * 3) توليد ملف PDF النهائي برسم علامات الصح والخطأ والدرجة ورفعه إلى graded-pdfs.
 * 4) تحديث الحالة إلى approved، ثم إلى sent_to_parent عند نجاح إرسال الواتساب.
 *
 * فشل الواتساب لا يلغي الاعتماد: يبقى التسليم approved ويمكن إعادة الإرسال لاحقًا.
 */
export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;

  const idCheck = uuidSchema.safeParse(id);
  if (!idCheck.success) {
    return Response.json({ error: "التسليم مش مظبوط. حدّث الصفحة وجرّب تاني." }, { status: 400 });
  }
  const submissionId = idCheck.data;

  let auth;
  try {
    auth = await requireApiAuth("grading.approve");
  } catch (error) {
    const response = authErrorResponse(error);
    if (response) return response;
    return Response.json({ error: "مش عارفين نتأكد من حسابك. اعمل تسجيل خروج وادخل تاني." }, { status: 500 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "الطلب مش مظبوط. جرّب تاني." }, { status: 400 });
  }

  const parsed = approveSubmissionSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json({ error: firstZodError(parsed.error) }, { status: 400 });
  }

  const { questions: edits, feedback_summary } = parsed.data;

  // اعتماد ورقة تاريخية بيعدي، والطلب الصريح بمادة/لغة تانية لا.
  const subjectGuard = await guardTeacherSubjectRequest(
    auth.teacherId,
    body as Record<string, unknown>
  );
  if (subjectGuard) return subjectGuard;

  const admin = createAdminClient();

  const { data: submission, error: submissionError } = await admin
    .from("submissions")
    .select(
      "id, assessment_id, student_id, raw_files_urls, status, ai_feedback_summary"
    )
    .eq("id", submissionId)
    .maybeSingle();

  if (submissionError) {
    return Response.json(
      { error: "مقدرناش نجيب التسليم. جرّب تاني." },
      { status: 500 }
    );
  }

  if (!submission) {
    return Response.json({ error: "مفيش تسليم بالبيانات دي." }, { status: 404 });
  }

  const { data: assessment } = await admin
    .from("assessments")
    .select("id, teacher_id, title, total_marks")
    .eq("id", submission.assessment_id)
    .maybeSingle();

  if (!assessment || assessment.teacher_id !== auth.teacherId) {
    return Response.json({ error: "مفيش تسليم بالبيانات دي." }, { status: 404 });
  }

  if (submission.status === "pending_ai") {
    return Response.json(
      { error: "التصحيح الآلي لسه ما خلصش للتسليم ده." },
      { status: 409 }
    );
  }

  if (submission.status === "sent_to_parent") {
    return Response.json(
      { error: "التسليم ده اتعتمد واتبعث قبل كده." },
      { status: 409 }
    );
  }

  const { data: grades, error: gradesError } = await admin
    .from("question_grades")
    .select("*")
    .eq("submission_id", submissionId)
    .order("question_number", { ascending: true });

  if (gradesError || !grades || grades.length === 0) {
    return Response.json(
      { error: "مفيش درجات أسئلة للتسليم ده." },
      { status: 409 }
    );
  }

  const editsByNumber = new Map(edits.map((edit) => [edit.question_number, edit]));
  const knownNumbers = new Set(grades.map((grade) => grade.question_number));
  const unknown = edits.find((edit) => !knownNumbers.has(edit.question_number));
  if (unknown) {
    return Response.json(
      { error: `السؤال رقم ${unknown.question_number} مش موجود في هذا التسليم.` },
      { status: 400 }
    );
  }

  const merged = grades.map((grade) => {
    const edit = editsByNumber.get(grade.question_number);
    const awarded = edit
      ? Math.min(Math.max(0, edit.awarded_mark), grade.max_mark)
      : grade.awarded_mark;
    const comment =
      edit && edit.ai_comment !== undefined ? edit.ai_comment : grade.ai_comment;
    return {
      ...grade,
      awarded_mark: awarded,
      is_correct: awarded >= grade.max_mark,
      ai_comment: comment,
    };
  });

  for (const row of merged) {
    const { error: updateGradeError } = await admin
      .from("question_grades")
      .update({
        awarded_mark: row.awarded_mark,
        is_correct: row.is_correct,
        ai_comment: row.ai_comment,
      })
      .eq("id", row.id);

    if (updateGradeError) {
      return Response.json(
        { error: "مقدرناش نحفظ تعديلات الدرجات. جرّب تاني." },
        { status: 500 }
      );
    }
  }

  const rawTotal = merged.reduce((sum, row) => sum + row.awarded_mark, 0);
  const finalScore = Math.min(
    Math.round(rawTotal * 100) / 100,
    assessment.total_marks
  );

  const filePaths = Array.isArray(submission.raw_files_urls)
    ? submission.raw_files_urls.filter(
        (item): item is string => typeof item === "string" && item.length > 0
      )
    : [];

  if (filePaths.length === 0) {
    return Response.json(
      { error: "مفيش ملفات أصلية للتسليم ده." },
      { status: 409 }
    );
  }

  let pdfBytes: Uint8Array;
  try {
    const sources: PdfSourcePage[] = [];
    for (const path of filePaths) {
      const { data: blob, error: downloadError } = await admin.storage
        .from(RAW_BUCKET)
        .download(path);
      if (downloadError || !blob) {
        throw new Error(`مقدرناش نحمّل الملف ${path}.`);
      }
      sources.push({
        bytes: new Uint8Array(await blob.arrayBuffer()),
        mimeType: blob.type || guessMimeType(path),
      });
    }

    const marks: PdfQuestionMark[] = merged.map((row) => ({
      question_number: row.question_number,
      awarded_mark: row.awarded_mark,
      max_mark: row.max_mark,
      is_correct: row.is_correct,
      bounding_box: (row.bounding_box as BoundingBox | null) ?? null,
      page_index: row.page_index ?? 0,
    }));

    pdfBytes = await renderGradedPdf({
      files: sources,
      marks,
      finalScore,
      totalMarks: assessment.total_marks,
    });
  } catch (error) {
    logAiError("approve-pdf", error);
    return Response.json(
      { error: aiErrorMessage(error, "مقدرناش نطلّع ملف PDF. جرّب تاني.") },
      { status: 500 }
    );
  }

  const pdfPath = `${auth.teacherId}/${submissionId}.pdf`;
  const { error: uploadError } = await admin.storage
    .from(GRADED_BUCKET)
    .upload(pdfPath, pdfBytes, {
      contentType: "application/pdf",
      upsert: true,
    });

  if (uploadError) {
    return Response.json(
      { error: "مقدرناش نرفع ملف الـPDF النهائي. جرّب تاني." },
      { status: 500 }
    );
  }

  const finalSummary =
    feedback_summary !== undefined
      ? feedback_summary
      : submission.ai_feedback_summary;

  const { error: approveError } = await admin
    .from("submissions")
    .update({
      status: "approved",
      final_score: finalScore,
      ai_feedback_summary: finalSummary,
      graded_pdf_url: pdfPath,
      reviewed_by: auth.userId,
      approved_at: new Date().toISOString(),
    })
    .eq("id", submissionId);

  if (approveError) {
    return Response.json(
      { error: "مقدرناش نحدّث حالة التسليم. جرّب تاني." },
      { status: 500 }
    );
  }

  // إشعار ويب بموافقة الطالب فقط: نتيجته اتعتمدت وبقت جاهزة.
  after(async () => {
    const [{ data: studentRow }, { data: teacher }] = await Promise.all([
      admin.from("students").select("portal_user_id, group_id").eq("id", submission.student_id).maybeSingle(),
      admin.from("teachers").select("name, subject").eq("id", auth.teacherId).maybeSingle(),
    ]);
    const { data: group } = studentRow?.group_id
      ? await admin.from("groups").select("name").eq("id", studentRow.group_id).maybeSingle()
      : { data: null };
    if (studentRow?.portal_user_id) {
      await sendPushToUsers(
        [studentRow.portal_user_id as string],
        "result",
        {
          title: teacherNotificationTitle({ teacherName: teacher?.name, subject: teacher?.subject, groupName: group?.name, kind: "result", headline: assessment.title }),
          body: `اتعتمد تصحيح «${assessment.title}». افتح النتائج عشان تشوف درجتك وملاحظات ${teacher?.name ?? "مدرسك"}.`,
          url: "/student/results",
          tag: `result-${submissionId}`,
        },
        `result:${submissionId}`
      );
    }
  });

  return Response.json(
    {
      ok: true,
      status: "approved",
      final_score: finalScore,
    },
    { status: 200 }
  );
}
