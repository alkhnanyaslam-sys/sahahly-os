import { getAuthContext } from "@/lib/auth";
import { getStudentContext } from "@/lib/student-auth";
import type { BillingAudience } from "@/lib/billing";

/**
 * مين صاحب طلب التفعيل: طالب منصة (student_profiles.user_id) أو صاحب حساب
 * المدرس نفسه (teachers.id) — المساعد ما يشتريش باقة باسم المدرس.
 */
export interface BillingActor {
  audience: BillingAudience;
  subjectId: string;
  name: string;
  email: string | null;
}

export async function resolveBillingActor(): Promise<BillingActor | null> {
  const student = await getStudentContext();
  if (student) {
    return {
      audience: "student",
      subjectId: student.userId,
      name: student.fullName,
      email: student.email,
    };
  }
  const auth = await getAuthContext();
  if (auth && auth.role === "owner") {
    return {
      audience: "teacher",
      subjectId: auth.teacherId,
      name: auth.name,
      email: auth.email,
    };
  }
  return null;
}

export function sameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  try {
    return new URL(origin).origin === new URL(request.url).origin;
  } catch {
    return false;
  }
}

export const BILLING_HEADERS = {
  "Cache-Control": "no-store, max-age=0",
  "X-Robots-Tag": "noindex, nofollow",
} as const;
