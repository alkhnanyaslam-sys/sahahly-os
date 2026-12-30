import type { Metadata } from "next";
import Link from "next/link";
import { requireStudent } from "@/lib/student-auth";
import { personalizationFor } from "@/lib/student-personalization";
import StudentSections from "@/components/student/StudentSections";
import { PageHeader, PageShell } from "@/components/student/StudentUI";
import DemoIcon from "@/components/student/DemoIcon";
import AttendanceQrCard from "@/components/student/AttendanceQrCard";
import StudentPasswordForm from "@/components/student/StudentPasswordForm";
import StudentSignOut from "@/components/student/StudentSignOut";
import { AccountSecurityCard, SessionCard, SubjectCard, SubjectMapNote } from "@/components/student/DemoBodies";
import { createAdminClient } from "@/lib/supabase/server";
import ActivityHeatmap from "@/components/visual/ActivityHeatmap";
import MyTeachers from "@/components/student/MyTeachers";
import { membershipsForStudent } from "@/lib/student-teachers";
import { cairoDayKey, cairoKeyOf, addDaysKey } from "@/components/visual/dates";

export const metadata: Metadata = { title: "ملفي الدراسي" };
export const dynamic = "force-dynamic";

const LANGUAGE_LABELS: Record<string, string> = {
  ar: "العربية",
  en: "English",
  fr: "Français",
  de: "Deutsch",
};

/**
 * ملفي الدراسي: البريد المسجل ظاهر، تعيين/تغيير كلمة السر، وبيانات
 * الصف للعرض فقط (تفاصيلها وقفلها في /student/track). الجلسة جلسة
 * Supabase دائمة، فالطالب مش بيعيد إدخال بياناته كل مرة.
 */
export default async function StudentProfilePage() {
  const student = await requireStudent();
  const memberships = await membershipsForStudent(student.userId).catch(() => []);
  const personalization = await personalizationFor(student.userId).catch(
    () => null
  );

  // نشاط المذاكرة الحقيقي: كويزات منتهية آخر ~12 أسبوعًا (استعلام خفيف
  // على جلسات الطالب نفسه فقط، بلا لمس بنك الأسئلة).
  const todayKey = cairoDayKey();
  const activityCounts: Record<string, number> = {};
  try {
    const admin = createAdminClient();
    const { data: sessions } = await admin
      .from("quiz_sessions")
      .select("finished_at, created_at")
      .eq("user_id", student.userId)
      .eq("status", "submitted")
      .gte("created_at", `${addDaysKey(todayKey, -90)}T00:00:00Z`)
      .order("created_at", { ascending: false })
      .limit(1000)
      .abortSignal(AbortSignal.timeout(5000));
    for (const session of sessions ?? []) {
      const stamp = (session.finished_at as string | null) ?? (session.created_at as string);
      const key = cairoKeyOf(stamp);
      activityCounts[key] = (activityCounts[key] ?? 0) + 1;
    }
  } catch {
    // فشل الاستعلام لا يكسر الصفحة: الخريطة تظهر بحالة البداية.
  }

  const rows: [string, string][] = [
    ["العمر", String(student.age)],
    ["الدولة", student.country],
    ["لغة الدراسة", LANGUAGE_LABELS[student.studyLanguage] ?? student.studyLanguage],
    ["رقم الواتساب", student.whatsapp],
    ...(personalization?.gradeName
      ? [["الصف", personalization.gradeName] as [string, string]]
      : []),
    ...(personalization?.trackName
      ? [["النظام والشعبة", personalization.trackName] as [string, string]]
      : []),
  ];

  return (
    <PageShell width="focus">
      <AccountSecurityCard email={student.email} />
      <SessionCard fullName={student.fullName} email={student.email} />
      <StudentSections variant="bar" />
      <PageHeader demoIcon="grad"
          title="ملفي الدراسي"
          description="بياناتك الدراسية المؤكدة عند إنشاء الحساب — للعرض فقط."
          className="mt-5"
        />
      <section className="card" aria-label="بياناتك الدراسية">
        <div className="summary">
          <div className="row"><span className="muted">الاسم</span><b>{student.fullName}</b></div>
          <div className="row"><span className="muted">البريد</span><b dir="ltr">{student.email ?? "—"}</b></div>
          {rows.map(([label, value]) => (
            <div className="row" key={label}>
              <span className="muted">{label}</span>
              <b>{value}</b>
            </div>
          ))}
        </div>
        <p className="warn-strip profile-warn" role="note" style={{ marginTop: "1rem" }}>
          <DemoIcon name="lock" /> <b>بيانات الصف مقفولة:</b> الصف والنظام والشعبة والسنة والترم
          اتأكدوا عند إنشاء الحساب، وتغييرهم غير متاح من حساب الطالب.
          {personalization?.complete ? (
            <> <Link href="/student/track">شوف صفك وشعبتك</Link></>
          ) : (
            <> <Link href="/student/onboarding">كمّل التأهيل عشان موادك تفتح</Link></>
          )}
        </p>
        <div style={{ display: "flex", gap: ".6rem", flexWrap: "wrap", marginTop: "1.2rem" }}>
          <Link href="/student/settings" className="ghost-btn" style={{ textDecoration: "none" }}>
            <DemoIcon name="gear" /> الإعدادات
          </Link>
          <StudentSignOut label="تسجيل الخروج" />
        </div>
      </section>

      <MyTeachers memberships={memberships} />
      <ActivityHeatmap counts={activityCounts} todayKey={todayKey} />

      <section className="card mt" id="student-password" aria-label="كلمة السر">
        <h3>كلمة السر</h3>
        <p className="card-sub">
          عيّن كلمة سر أو غيّرها، وادخل بيها مع بريدك المسجل. جلستك الحالية هتفضل
          شغالة على جهازك.
        </p>
        <div style={{ marginTop: "1rem" }}>
          <StudentPasswordForm email={student.email} />
        </div>
      </section>

      <AttendanceQrCard />

      <SubjectMapNote gradeName={personalization?.gradeName} trackName={personalization?.trackName} />
      {personalization?.subjects.length ? (
        <>
          <div className="sec-title"><h2>موادي الحالية — كلها مفتوحة</h2></div>
          <div className="subjects-grid">
            {personalization.subjects.map((subject) => (
              <SubjectCard key={subject.id} name={subject.name} href="/student/bank" />
            ))}
          </div>
        </>
      ) : null}
    </PageShell>
  );
}
