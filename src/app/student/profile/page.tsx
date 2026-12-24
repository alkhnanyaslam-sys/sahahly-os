import type { Metadata } from "next";
import Link from "next/link";
import { requireStudent } from "@/lib/student-auth";
import { personalizationFor } from "@/lib/student-personalization";
import StudentSections from "@/components/student/StudentSections";
import { PageHeader, PageShell } from "@/components/student/StudentUI";
import DemoIcon from "@/components/student/DemoIcon";
import { UserRound } from "lucide-react";
import StudentPasswordForm from "@/components/student/StudentPasswordForm";
import StudentSignOut from "@/components/student/StudentSignOut";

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
  const personalization = await personalizationFor(student.userId).catch(
    () => null
  );

  const rows: [string, string][] = [
    ["الاسم", student.fullName],
    ["العمر", String(student.age)],
    ["الدولة", student.country],
    ["لغة الدراسة", LANGUAGE_LABELS[student.studyLanguage] ?? student.studyLanguage],
    ["رقم الواتساب", student.whatsapp],
    ...(personalization?.gradeName
      ? [["الصف", personalization.gradeName] as [string, string]]
      : []),
    ...(personalization?.trackName
      ? [["الشعبة", personalization.trackName] as [string, string]]
      : []),
  ];

  return (
    <PageShell width="focus">
      <StudentSections variant="bar" />
      <PageHeader
          icon={UserRound} demoIcon="grad"
          tone="teal"
          title="ملفي الدراسي"
          description="بياناتك الدراسية المؤكدة عند إنشاء الحساب — للعرض فقط."
          actions={<StudentSignOut />}
          className="mt-5"
        />

      <section className="card mb" style={{ marginTop: "1rem" }} aria-label="حسابي والأمان">
        <h3>
          <DemoIcon name="shield" /> حسابي والأمان
        </h3>
        <div className="x-acct" style={{ marginTop: ".7rem" }}>
          <span className="pill green">✓ بريد موثق</span>
          <span className="em" dir="ltr">{student.email ?? "—"}</span>
          <span className="pill blue">الدخول: البريد وكلمة السر</span>
        </div>
        <p className="card-sub" style={{ margin: ".6rem 0" }}>
          ده البريد اللي سجلت بيه، وبيوصلك عليه كود التحقق حتى لو دخلت بجوجل.
        </p>
      </section>
      <section className="card mt-5 overflow-hidden" aria-label="بيانات الحساب">
        <div className="border-b border-line px-4 py-3.5 sm:px-5">
          <h2 className="text-base font-bold text-ink">بيانات الحساب</h2>
        </div>
        <dl className="divide-y divide-line">
          <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 sm:px-5">
            <dt className="text-sm font-semibold text-ink-muted">البريد المسجل</dt>
            <dd dir="ltr" className="text-left text-sm font-extrabold text-ink">
              {student.email ?? "—"}
            </dd>
          </div>
          {rows.map(([label, value]) => (
            <div
              key={label}
              className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 sm:px-5"
            >
              <dt className="text-sm font-semibold text-ink-muted">{label}</dt>
              <dd className="text-sm font-extrabold text-ink">{value}</dd>
            </div>
          ))}
        </dl>
        <div className="border-t border-line px-4 py-3.5 sm:px-5">
          {personalization?.complete ? (
            <p className="text-sm leading-7 text-ink-soft">
              بيانات صفك متأكدة ومش بتتغيّر من حسابك.{" "}
              <Link href="/student/track" className="link-quiet">
                شوف صفك وشعبتك
              </Link>
            </p>
          ) : (
            <p className="text-sm leading-7 text-ink-soft">
              لسه ما كمّلتش بيانات صفك.{" "}
              <Link href="/student/onboarding" className="link-quiet">
                كمّل التأهيل عشان موادك تفتح
              </Link>
            </p>
          )}
        </div>
      </section>

      <section className="card mt-4 p-4 sm:p-5" aria-label="كلمة السر">
        <h2 className="text-base font-bold text-ink">كلمة السر</h2>
        <p className="mt-1 text-sm leading-7 text-ink-soft">
          عيّن كلمة سر أو غيّرها، وادخل بيها مع بريدك المسجل. جلستك الحالية هتفضل
          شغالة على جهازك.
        </p>
        <div className="mt-4">
          <StudentPasswordForm email={student.email} />
        </div>
      </section>

      <section className="card mt-4 p-4 sm:p-5" aria-label="جلستك وحسابك">
        <h2 className="text-base font-extrabold text-ink">جلستك وحسابك</h2>
        <p className="mt-1 text-sm leading-7 text-ink-soft">
          جلستك دائمة على جهازك، فمش هتعيد إدخال بياناتك كل مرة. لو عايز تدخل
          بحساب تاني، بدّل الحساب وهترجع لصفحة الدخول.
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          <StudentSignOut label="تبديل حساب" />
          <StudentSignOut />
        </div>
      </section>
    </PageShell>
  );
}
