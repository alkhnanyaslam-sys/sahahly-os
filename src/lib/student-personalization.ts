import { createAdminClient } from "@/lib/supabase/server";
import { signupOptions } from "@/lib/signup-options";
import {
  isKnownCurriculumSubject,
  personalizationFromOptions,
  subjectInPersonalization,
  type Personalization,
} from "@/lib/student-personalization-core";

export type { Personalization, PersonalSubject } from "@/lib/student-personalization-core";
export {
  isKnownCurriculumSubject,
  normalizeSubjectName,
  personalizationFromOptions,
  subjectInPersonalization,
  tracksOfGrade,
} from "@/lib/student-personalization-core";

/**
 * تخصيص الطالب من ملفه وخريطة المنهج المخزنة (كاش ساعة).
 * قراءة ملف واحدة بمهلة، ومفيش مسح بنك — إصلاحات السرعة زي ما هي.
 */
export async function personalizationFor(userId: string): Promise<Personalization> {
  const admin = createAdminClient();
  const [profileResult, options] = await Promise.all([
    admin
      .from("student_profiles")
      .select("track_id, grade_id")
      .eq("user_id", userId)
      .abortSignal(AbortSignal.timeout(5000))
      .maybeSingle<{ track_id: string | null; grade_id: string | null }>(),
    signupOptions(),
  ]);
  return personalizationFromOptions(
    options,
    profileResult.data?.grade_id ?? null,
    profileResult.data?.track_id ?? null
  );
}

export interface SubjectGuard {
  allowed: boolean;
  /** ملف الطالب ناقص (بلا صف، أو صف له شعب وبلا شعبة). */
  profileIncomplete: boolean;
  personalization: Personalization;
}

/** الحارس الموحد: المادة دي من مواد مسار الطالب؟ */
export async function assertSubjectAllowed(
  userId: string,
  subjectName: string
): Promise<SubjectGuard> {
  const personalization = await personalizationFor(userId);
  return {
    allowed: subjectInPersonalization(personalization, subjectName),
    profileIncomplete: !personalization.complete,
    personalization,
  };
}

/**
 * رد موحد لرفض المادة: ملف ناقص 409 `profile_incomplete` يوجه
 * للاستكمال، ومادة خارج المسار 403. لا محتوى عشوائي في الحالتين.
 */
export function subjectGuardResponse(guard: SubjectGuard): Response {
  if (guard.profileIncomplete) {
    return Response.json(
      {
        error: "كمّل بياناتك الدراسية الأول (الصف والشعبة) عشان موادك تظهر لك.",
        code: "profile_incomplete",
        complete_at: "/student/track",
      },
      { status: 409 }
    );
  }
  return Response.json(
    { error: "المادة دي مش من مواد مسارك. اختار مادة من مواد شعبتك." },
    { status: 403 }
  );
}

/** هل الاسم مادة منهج معروفة في أي مسار؟ (لتمييز العنوان الحر) */
export async function isKnownSubject(subjectName: string): Promise<boolean> {
  return isKnownCurriculumSubject(await signupOptions(), subjectName);
}
