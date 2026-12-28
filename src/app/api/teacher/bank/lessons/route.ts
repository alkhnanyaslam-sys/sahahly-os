import { createAdminClient } from "@/lib/supabase/server";
import { authErrorResponse, requireApiAuth } from "@/lib/auth";
import { canonicalSubject } from "@/config/subjects";
import {
  fetchTeacherPaperLessons,
  resolveTeacherPaperScope,
} from "@/lib/teacher-paper-lessons-server";

export const runtime = "nodejs";

/**
 * جزئيات منهجية نظيفة لمادة المدرس فقط، بعدّاد لكل جزئية.
 * لا أسماء مصادر ولا نماذج ولا أكواد — دروس وأبواب حقيقية فقط،
 * وأي طلب لمادة غير مادة المدرس بيترفض 403.
 */
export async function GET(request: Request) {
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
  const url = new URL(request.url);
  const subject = (url.searchParams.get("subject") ?? "").trim();
  const admin = createAdminClient();
  const gradeParam = Number(url.searchParams.get("grade") ?? "");
  const scope = await resolveTeacherPaperScope(admin, auth.teacherId ?? auth.userId, {
    grade: gradeParam >= 1 && gradeParam <= 3 ? gradeParam : 3,
    system: url.searchParams.get("system") === "baccalaureate" ? "baccalaureate" : "general",
    track: url.searchParams.get("track"),
  });
  if (!scope || (subject && canonicalSubject(subject) !== scope.subject)) {
    return Response.json({ error: "الورقة بتشتغل على مادة المدرس بس." }, { status: 403 });
  }
  try {
    const lessons = await fetchTeacherPaperLessons(admin, scope);
    return Response.json({ subject: scope.subject, lessons });
  } catch {
    return Response.json({ error: "مقدرناش نجيب الجزئيات دلوقتي." }, { status: 500 });
  }
}
