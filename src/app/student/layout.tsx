import type { ReactNode } from "react";
import { getStudentContext } from "@/lib/student-auth";
import SessionWatermark from "@/components/student/SessionWatermark";

/**
 * تخطيط قسم الطالب: علامة مائية خفيفة بكود الجلسة فوق المحتوى التعليمي.
 * صفحات الدخول والتسجيل بلا جلسة فبلا علامة. الحدود موثقة في المكوّن:
 * ردع وتتبع تسريب، مش منع تصوير مطلق — الويب ما يقدرش يضمن ده.
 */
export default async function StudentLayout({ children }: { children: ReactNode }) {
  const student = await getStudentContext().catch(() => null);
  return (
    <>
      {student ? <SessionWatermark userId={student.userId} /> : null}
      {children}
    </>
  );
}
