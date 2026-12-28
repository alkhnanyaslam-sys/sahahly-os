import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/server";
import { requireApiStudent, studentAuthErrorResponse } from "@/lib/student-auth";
import { consumePlanQuota } from "@/lib/plan-usage";
import { studentPlanFor } from "@/lib/student-plan";
import { summarizeMaterial } from "@/lib/gemini";
import { aiErrorCode, logAiError } from "@/lib/ai-errors";
import { containsStyleGuideOverlap, styleGuideForStudent } from "@/lib/external-books";

export const runtime = "nodejs";
export const maxDuration = 60;

const bodySchema = z.object({ material_id: z.string().uuid() });

function sameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  try {
    return new URL(origin).origin === new URL(request.url).origin;
  } catch {
    return false;
  }
}

export async function POST(request: Request) {
  if (!sameOrigin(request)) return Response.json({ error: "الطلب ده مش مسموح من هنا." }, { status: 403 });

  let student;
  try {
    student = await requireApiStudent();
  } catch (error) {
    const response = studentAuthErrorResponse(error);
    if (response) return response;
    return Response.json({ error: "مش عارفين نتأكد من حسابك. اعمل تسجيل خروج وادخل تاني." }, { status: 500 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "الطلب مش مظبوط. جرّب تاني." }, { status: 400 });
  }
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) return Response.json({ error: "البيانات ناقصة أو مش مظبوطة. راجعها وجرّب تاني." }, { status: 400 });

  const admin = createAdminClient();
  const { data: row } = await admin
    .from("student_materials")
    .select("id, extracted_text, text_truncated, text_state")
    .eq("id", parsed.data.material_id)
    .eq("user_id", student.userId)
    .maybeSingle();

  if (!row) return Response.json({ error: "الملف ده مش موجود." }, { status: 404 });
  if (row.text_state !== "ok" || !row.extracted_text) {
    return Response.json(
      {
        error:
          row.text_state === "scanned"
            ? "الملف ده مش مقروء، فمفيش ملخص منه. ارفع نسخة أوضح."
            : "الملف اترفع بس معالجته وقفت. جرّب تاني بعد شوية.",
      },
      { status: 422 }
    );
  }

  // نفس عدّاد ملخصات الطالب بمساريها وحدود باقته.
  const plan = await studentPlanFor(student.userId);
  const quota = await consumePlanQuota({
    service: "student-summary",
    subjectId: student.userId,
    perDay: plan.limits.summariesPerDay,
    perMonth: plan.limits.summariesPerMonth,
    label: "الملخصات",
    planLabel: plan.label,
  });
  if (!quota.allowed) {
    return Response.json({ error: quota.error }, { status: 429 });
  }

  try {
    const materialId = String(row.id);
    const { data: profile } = await (admin.from("student_profiles") as any)
      .select("subject_id")
      .eq("user_id", student.userId)
      .maybeSingle();
    let subjectName: string | null = null;
    if (profile?.subject_id) {
      const { data: subjectRow } = await (admin.from("subjects") as any)
        .select("name")
        .eq("id", profile.subject_id)
        .maybeSingle();
      subjectName = (subjectRow?.name as string) ?? null;
    }
    // مرجع الأسلوب لنفس المرحلة والصف والمادة، من الكتب الخارجية المفهرسة.
    const styleGuide = await styleGuideForStudent(admin, {
      userId: student.userId,
      subjectName: subjectName ?? "",
      query: String(row.extracted_text).slice(0, 800),
    });
    const summary = await summarizeMaterial({
      text: row.extracted_text,
      subject: subjectName ?? null,
      truncated: Boolean(row.text_truncated),
      styleGuide: styleGuide.prompt || null,
    });

    if (containsStyleGuideOverlap(JSON.stringify(summary), styleGuide.passages)) {
      return Response.json({ error: "مقدرناش نعمل الملخص. جرّب تاني." }, { status: 502 });
    }

    await admin
      .from("student_materials")
      .update({
        summary: JSON.stringify(summary),
        style_sources: styleGuide.sources.length > 0 ? styleGuide.sources : null,
      })
      .eq("id", materialId)
      .eq("user_id", student.userId);

    return Response.json({ ok: true, summary });
  } catch (error) {
    await quota.refund();
    logAiError("material-summary", error);
    return Response.json(
      { error: "مقدرناش نعمل الملخص. جرّب تاني.", code: aiErrorCode(error) },
      { status: 502 }
    );
  }
}
