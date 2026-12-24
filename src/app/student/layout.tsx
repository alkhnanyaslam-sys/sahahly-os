import type { ReactNode } from "react";
import { IBM_Plex_Sans_Arabic, Rubik } from "next/font/google";
import "./student-exact.css";

const plexArabic = IBM_Plex_Sans_Arabic({ subsets:["arabic","latin"], weight:["400","500","600","700"], display:"swap", variable:"--font-plex-arabic" });
const rubik = Rubik({ subsets:["arabic","latin"], weight:["500","600","700","800"], display:"swap", variable:"--font-rubik" });
const fonts = `${plexArabic.variable} ${rubik.variable}`;
const scope = `${fonts} student-exact`;
import { getStudentContext } from "@/lib/student-auth";
import SessionWatermark from "@/components/student/SessionWatermark";
import StudentChrome from "@/components/student/StudentChrome";
import StudentBell from "@/components/student/StudentBell";
import { personalizationFor } from "@/lib/student-personalization";

/**
 * تخطيط قسم الطالب: علامة مائية خفيفة بكود الجلسة فوق المحتوى التعليمي،
 * وشريط جانبي كحلي وزر مساعد عائم للطالب المسجّل.
 * صفحات الدخول والتسجيل بلا جلسة فبلا علامة ولا إطار. الحدود موثقة في
 * مكوّن العلامة: ردع وتتبع تسريب، مش منع تصوير مطلق — الويب ما يقدرش
 * يضمن ده.
 *
 * دخول Google اختيار حساب وبس، بلا كود تحقق. الجلسة نفسها جلسة
 * Supabase دائمة بالكوكيز، فالطالب مش بيعيد إدخال بياناته كل مرة.
 */
export default async function StudentLayout({ children }: { children: ReactNode }) {
  const student = await getStudentContext().catch(() => null);
  // الدخول/التسجيل/التأهيل بره نطاق النقل الحرفي (فرق تانية) — بلا student-exact.
  if (!student) return <div className={fonts}>{children}</div>;

  const personalization = await personalizationFor(student.userId).catch(() => null);

  return (
    <div className={scope}>
      <SessionWatermark userId={student.userId} />
      <StudentChrome
        fullName={student.fullName}
        email={student.email}
        gradeName={personalization?.gradeName ?? null}
        trackName={personalization?.trackName ?? null}
        googlePending={false}
        bell={<StudentBell userId={student.userId} />}
      >
        {children}
      </StudentChrome>
    </div>
  );
}
