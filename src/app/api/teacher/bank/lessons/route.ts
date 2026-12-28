import { createAdminClient } from "@/lib/supabase/server";
import { authErrorResponse, requireApiAuth } from "@/lib/auth";
import {
  fetchTeacherBankPartials,
  resolveLockedTeacherSubject,
  subjectLockError,
} from "@/lib/teacher-subject-lock";
import { parseTeacherBankScope, publicPartial } from "@/lib/teacher-bank-core";

export const runtime = "nodejs";

/**
 * جزئيات منهج مادة المدرس — مقفولة على مادته بس.
 *
 * قاعدة إسلام: «مدرس اختار مادة مفيش غير المادة دي بس جوه». المادة
 * بتتقرا من حساب المدرس، وطلب مادة تانية بيرجع 403، والقايمة
 * جزئيات منهجية نظيفة مدمجة (نفس الجزئية من مفاتيح مختلفة بند
 * واحد) بلا أسماء مصادر ولا نماذج ولا مفاتيح خام، وفي نطاق
 * صف/نظام/شعبة واحد بلا خلط، وبلغة المادة بس.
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
  const scope = parseTeacherBankScope({
    grade: url.searchParams.get("grade"),
    system: url.searchParams.get("system"),
    track: url.searchParams.get("track"),
  });
  if (!scope) {
    return Response.json({ error: "الصف أو النظام أو الشعبة مش مظبوطين." }, { status: 400 });
  }

  const admin = createAdminClient();
  const lockedSubject = await resolveLockedTeacherSubject(admin, auth.teacherId);
  const lockError = subjectLockError(lockedSubject, url.searchParams.get("subject"));
  if (lockError) return lockError;

  try {
    const partials = await fetchTeacherBankPartials(admin, {
      subject: lockedSubject as string,
      scope,
      generatorMode: url.searchParams.get("generator_mode") === "1",
      teacherUserId: auth.userId,
    });
    return Response.json({
      ok: true,
      subject: lockedSubject,
      scope,
      partials: partials.map(publicPartial),
    });
  } catch {
    return Response.json({ error: "مقدرناش نجيب الجزئيات دلوقتي." }, { status: 500 });
  }
}
