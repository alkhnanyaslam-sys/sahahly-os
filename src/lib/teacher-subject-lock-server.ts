import { cache } from "react";
import { createAdminClient } from "@/lib/supabase/server";
import {
  requestedSubjectOf,
  subjectRequestViolation,
  subjectTextViolation,
  teacherSubjectLabel,
  type SubjectRequest,
} from "@/lib/teacher-subject-lock-core";

/**
 * غلاف خادمي لقفل مادة المدرس: مادة المدرس بتتقرا من teachers.subject
 * لصاحب الجلسة (أو مدرس المساعد) بس، وكل حارس بيرجع Response 403
 * جاهز أو null لو الطلب على مادته. المنطق النقي في
 * teacher-subject-lock-core.ts وقابل للاختبار بلا قاعدة.
 */

export const getTeacherSubject = cache(async (teacherId: string): Promise<string> => {
  const admin = createAdminClient();
  const { data } = await admin
    .from("teachers")
    .select("subject")
    .eq("id", teacherId)
    .abortSignal(AbortSignal.timeout(5000))
    .maybeSingle<{ subject: string | null }>();
  return teacherSubjectLabel(data?.subject ?? "");
});

function forbidden(error: string): Response {
  return Response.json({ error }, { status: 403 });
}

/** طلب صريح بمادة/لغة (باراميترات أو جسم) غير مادة المدرس → 403. */
export async function guardTeacherSubjectRequest(
  teacherId: string,
  source: URLSearchParams | Record<string, unknown> | null | undefined
): Promise<Response | null> {
  // الاستخراج دايمًا من requestedSubjectOf: قيمة subject غير نصية في
  // جسم ملعوب فيه بتتتجاهل بدل ما توقع الحارس نفسه.
  const request = requestedSubjectOf(source);
  if (!request.subject && !request.language) return null;
  const violation = subjectRequestViolation(await getTeacherSubject(teacherId), request);
  return violation ? forbidden(violation) : null;
}

/** نص إنشاء/بحث/توليد بيذكر مادة تانية صراحة → 403. */
export async function guardTeacherSubjectText(
  teacherId: string,
  text: string | null | undefined,
  action: string
): Promise<Response | null> {
  if (!text?.trim()) return null;
  const violation = subjectTextViolation(await getTeacherSubject(teacherId), text, action);
  return violation ? forbidden(violation) : null;
}

/**
 * للصفحات الخادمية: رسالة الرفض لو الرابط طالب مادة/لغة غير مادة
 * المدرس، عشان الصفحة تعرض حالة منع بلا أي بيانات، وإلا null.
 */
export async function teacherSubjectPageViolation(
  teacherId: string,
  request: SubjectRequest
): Promise<string | null> {
  if (!request.subject && !request.language) return null;
  return subjectRequestViolation(await getTeacherSubject(teacherId), request);
}
