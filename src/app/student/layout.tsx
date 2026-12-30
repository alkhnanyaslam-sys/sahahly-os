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
import WebNotificationToast from "@/components/notifications/WebNotificationToast";
import { personalizationFor } from "@/lib/student-personalization";
import { studentPlanFor } from "@/lib/student-plan";
import { unreadCountForStudent } from "@/lib/notifications";
import { createAdminClient } from "@/lib/supabase/server";
import UsageBeacon from "@/components/UsageBeacon";
import { headers } from "next/headers";
import { redirect } from "next/navigation";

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

  const [personalization, plan, unread, dueResult] = await Promise.all([
    personalizationFor(student.userId).catch(() => null),
    studentPlanFor(student.userId).catch(() => null),
    unreadCountForStudent(student.userId).catch(() => 0),
    createAdminClient()
      .from("student_mistakes")
      .select("id", { count: "exact", head: true })
      .eq("user_id", student.userId)
      .lte("last_seen_at", new Date().toISOString())
      .abortSignal(AbortSignal.timeout(5000))
      .then((r) => r.count ?? 0, () => 0),
  ]);

  // طالب مكتمل بلا لغة ثانية: التحويل لخطوة اختيارها خادميًا قبل أي
  // رسم، بدل router.replace من العميل اللي كان بيتصادم مع redirect
  // صفحة /student وبيطلّع React #310 جوه AppRouter (فحص ليلي حي).
  if (personalization?.needsSecondLanguage) {
    const pathname = (await headers()).get("x-pathname") ?? "";
    const exempt =
      pathname.startsWith("/student/onboarding") ||
      pathname.startsWith("/student/login") ||
      pathname.startsWith("/student/signup") ||
      pathname.startsWith("/student/auth");
    if (pathname && !exempt) redirect("/student/onboarding");
  }

  return (
    <div className={scope}>
      <SessionWatermark userId={student.userId} />
      <UsageBeacon />
      <WebNotificationToast role="student" />
      <StudentChrome
        fullName={student.fullName}
        email={student.email}
        gradeName={personalization?.gradeName ?? null}
        trackName={personalization?.trackName ?? null}
        googlePending={false}
        needsSecondLanguage={Boolean(personalization?.needsSecondLanguage)}
        planLabel={plan?.label ?? null}
        mistakesDue={dueResult}
        unread={unread}
        subjects={personalization ? [...personalization.subjectNames] : []}
        bell={<StudentBell userId={student.userId} />}
      >
        {children}
      </StudentChrome>
    </div>
  );
}
