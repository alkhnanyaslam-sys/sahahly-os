import type { ReactNode } from "react";
import { getStudentContext } from "@/lib/student-auth";
import { createClient } from "@/lib/supabase/server";
import SessionWatermark from "@/components/student/SessionWatermark";
import StudentChrome from "@/components/student/StudentChrome";
import StudentBell from "@/components/student/StudentBell";

/**
 * تخطيط قسم الطالب: علامة مائية خفيفة بكود الجلسة فوق المحتوى التعليمي،
 * وشريط جانبي كحلي وزر مساعد عائم للطالب المسجّل.
 * صفحات الدخول والتسجيل بلا جلسة فبلا علامة ولا إطار. الحدود موثقة في
 * مكوّن العلامة: ردع وتتبع تسريب، مش منع تصوير مطلق — الويب ما يقدرش
 * يضمن ده.
 *
 * بوابة كود Google: لو الدخول كان بـGoogle ولسه كود البريد ما اتأكدش
 * (app_metadata.google_pending)، الإطار بيرجّع الطالب لخطوة الكود قبل
 * أي قسم. الجلسة نفسها جلسة Supabase دائمة بالكوكيز، فالطالب مش
 * بيعيد إدخال بياناته كل مرة.
 */
export default async function StudentLayout({ children }: { children: ReactNode }) {
  const student = await getStudentContext().catch(() => null);
  if (!student) return <>{children}</>;

  let googlePending = false;
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    googlePending = Boolean(
      (user?.app_metadata as Record<string, unknown> | undefined)?.google_pending
    );
  } catch {
    googlePending = false;
  }

  return (
    <>
      <SessionWatermark userId={student.userId} />
      <StudentChrome
        fullName={student.fullName}
        email={student.email}
        googlePending={googlePending}
        bell={<StudentBell userId={student.userId} />}
      >
        {children}
      </StudentChrome>
    </>
  );
}
