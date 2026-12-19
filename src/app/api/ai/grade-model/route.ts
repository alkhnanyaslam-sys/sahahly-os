import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { ApiAuthError, authErrorResponse, requireApiAuth } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/server";
import { runAiGrading } from "@/lib/ai-grading";

export const runtime = "nodejs";
export const maxDuration = 120;

/**
 * تشخيص مؤقت: تصحيح تسليم بموديل محدّد ورد الدرجات لكل سؤال.
 * الغرض: نفصل عيب الموديل عن عيب البرومبت بنفس الورقة ونفس النموذج.
 * محمي بصلاحية المالك، ومش بيلمس أي بيانات غير درجات التسليم المطلوب.
 */
const HEADERS = { "Cache-Control": "no-store, max-age=0", "X-Robots-Tag": "noindex, nofollow" };

const bodySchema = z.object({
  submission_id: z.string().uuid(),
  model: z.string().min(3),
  force: z.boolean().optional(),
  use_cache: z.boolean().optional(),
});

export async function POST(request: NextRequest) {
  let teacherId: string | null = null;
  try {
    const context = await requireApiAuth("grading.review");
    teacherId = context.teacherId;
  } catch (error) {
    const response = authErrorResponse(error);
    if (response) return response;
    if (error instanceof ApiAuthError) {
      return NextResponse.json({ error: error.message }, { status: error.status, headers: HEADERS });
    }
    return NextResponse.json({ error: "غير مسموح" }, { status: 403, headers: HEADERS });
  }

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "الطلب مش مظبوط." }, { status: 400, headers: HEADERS });
  }

  const { submission_id, model, force, use_cache } = parsed.data;
  const admin = createAdminClient();

  // نفس تحقق /api/ai/grade: التسليم لازم يكون تابع للمدرس اللي داخل.
  const { data: submission } = await admin
    .from("submissions")
    .select("id, assessment_id")
    .eq("id", submission_id)
    .maybeSingle();
  if (!submission) {
    return NextResponse.json({ error: "مفيش تسليم بالبيانات دي." }, { status: 404, headers: HEADERS });
  }
  const { data: assessment } = await admin
    .from("assessments")
    .select("teacher_id")
    .eq("id", submission.assessment_id)
    .maybeSingle();
  if (!assessment || assessment.teacher_id !== teacherId) {
    return NextResponse.json({ error: "مفيش تسليم بالبيانات دي." }, { status: 404, headers: HEADERS });
  }

  if (force) {
    await admin.from("submissions").update({ status: "pending_ai" } as never).eq("id", submission_id);
  }

  const result = await runAiGrading(submission_id, {
    model,
    useMarkSchemeCache: use_cache !== false,
  });
  return NextResponse.json({ model, ...result }, { status: result.ok ? 200 : 502, headers: HEADERS });
}
