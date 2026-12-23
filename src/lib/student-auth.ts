import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient, createAdminClient } from "@/lib/supabase/server";

export interface StudentContext {
  userId: string;
  email: string | null;
  fullName: string;
  age: number;
  country: string;
  studyLanguage: "ar" | "en" | "fr" | "de";
  subjectId: string | null;
  whatsapp: string;
  gradeId: string | null;
  /** بداية التجربة المجانية: تاريخ إنشاء الحساب. */
  createdAt: string;
}

export const getStudentContext = cache(
  async (): Promise<StudentContext | null> => {
    const supabase = await createClient();
    const {
      data: { user },
      error,
    } = await supabase.auth.getUser();

    if (error || !user) return null;
    // الحساب مش بيتفعّل قبل ما صاحبه يدخل كود تأكيد البريد.
    if (!user.email_confirmed_at) return null;
    // دخول Google كمان لازم يعدي على كود التحقق قبل أي قسم أو API طالب.
    if (
      (user.app_metadata as Record<string, unknown> | undefined)
        ?.google_pending === true
    )
      return null;

    const admin = createAdminClient();
    // قراءة الملف بمهلة أطول وإعادة محاولة واحدة عند الخطأ: فشل مؤقت
    // تحت التشبع كان بيتحول لـ«مفيش طالب» فيترمي على صفحة الدخول وهو
    // مسجّل فعلًا. الملف الناقص فعلًا بيرجع من غير خطأ فبيفضل مرفوض.
    let profile = null;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const result = await admin
        .from("student_profiles")
        .select(
          "user_id, full_name, age, country, study_language, subject_id, whatsapp, grade_id, created_at"
        )
        .eq("user_id", user.id)
        .abortSignal(AbortSignal.timeout(8000))
        .maybeSingle();
      if (!result.error) {
        profile = result.data;
        break;
      }
    }

    if (!profile) return null;

    return {
      userId: user.id,
      email: user.email ?? null,
      fullName: profile.full_name,
      age: profile.age,
      country: profile.country,
      studyLanguage: profile.study_language as StudentContext["studyLanguage"],
      subjectId: profile.subject_id,
      whatsapp: profile.whatsapp,
      gradeId: profile.grade_id,
      createdAt: profile.created_at as string,
    };
  }
);

/** للصفحات: يحوّل إلى دخول الطالب إن لم تكن هناك جلسة طالب. */
export async function requireStudent(): Promise<StudentContext> {
  const context = await getStudentContext();
  if (!context) redirect("/student/login");
  return context;
}

export class StudentAuthError extends Error {
  status = 401 as const;
  constructor() {
    super("لازم تسجّل دخول الأول.");
    this.name = "StudentAuthError";
  }
}

/** لمسارات الـ API: يرمي خطأً بدل التحويل. */
export async function requireApiStudent(): Promise<StudentContext> {
  const context = await getStudentContext();
  if (!context) throw new StudentAuthError();
  return context;
}

export function studentAuthErrorResponse(error: unknown): Response | null {
  if (error instanceof StudentAuthError) {
    return Response.json({ error: error.message }, { status: 401 });
  }
  return null;
}
