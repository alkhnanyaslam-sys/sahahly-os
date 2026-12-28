import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/server";
import { authErrorResponse, requireApiAuth } from "@/lib/auth";
import { canonicalSubject } from "@/config/subjects";
import { firstZodError } from "@/lib/validation";
import { matchPaperLessons } from "@/lib/teacher-paper-lessons-core";
import {
  fetchTeacherPaperLessons,
  resolveTeacherPaperScope,
} from "@/lib/teacher-paper-lessons-server";

export const runtime = "nodejs";

const bodySchema = z.object({
  subject: z.string().trim().max(100).optional(),
  text: z.string().trim().min(2).max(300),
  grade: z.number().int().min(1).max(3).nullable().optional(),
  system: z.enum(["general", "baccalaureate"]).nullable().optional(),
  track: z.string().trim().max(80).nullable().optional(),
});

/**
 * «اكتب عاوز الاختبار على إيه بالظبط»: نفهم النص ونطابقه بجزئيات
 * مادة المدرس الموجودة فعلًا، ونعرض ما فُهم ليؤكده قبل البناء.
 */
export async function POST(request: Request) {
  let auth;
  try {
    auth = await requireApiAuth("exam_generator.use");
  } catch (error) {
    const response = authErrorResponse(error);
    if (response) return response;
    return Response.json({ error: "مش عارفين نتأكد من حسابك." }, { status: 500 });
  }
  if (auth.readOnly) {
    return Response.json({ error: "التجربة خلصت أو الاشتراك انتهى." }, { status: 403 });
  }
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "الطلب مش مظبوط. جرّب تاني." }, { status: 400 });
  }
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) {
    return Response.json({ error: firstZodError(parsed.error) }, { status: 400 });
  }
  const admin = createAdminClient();
  const scope = await resolveTeacherPaperScope(admin, auth.teacherId ?? auth.userId, parsed.data);
  if (
    !scope ||
    (parsed.data.subject && canonicalSubject(parsed.data.subject) !== scope.subject)
  ) {
    return Response.json({ error: "الورقة بتشتغل على مادة المدرس بس." }, { status: 403 });
  }
  try {
    const lessons = await fetchTeacherPaperLessons(admin, scope);
    const { matched, understood } = matchPaperLessons(parsed.data.text, lessons);
    return Response.json({
      ok: true,
      subject: scope.subject,
      understood,
      matched,
      total_available: matched.reduce((sum, lesson) => sum + lesson.count, 0),
    });
  } catch {
    return Response.json({ error: "مقدرناش نفهم الطلب دلوقتي. جرّب تاني." }, { status: 500 });
  }
}
