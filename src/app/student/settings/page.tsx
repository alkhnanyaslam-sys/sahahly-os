import type { Metadata } from "next";
import Link from "next/link";
import { Settings } from "lucide-react";
import { requireStudent } from "@/lib/student-auth";
import AccessibilitySettings from "@/components/AccessibilitySettings";
import ThemeToggle from "@/components/ThemeToggle";
import StudentPasswordForm from "@/components/student/StudentPasswordForm";
import StudentSections from "@/components/student/StudentSections";
import StudentSignOut from "@/components/student/StudentSignOut";
import { PageHeader, PageShell } from "@/components/student/StudentUI";
import DemoIcon from "@/components/student/DemoIcon";

export const metadata: Metadata = { title: "الإعدادات" };
export const dynamic = "force-dynamic";

/** الإعدادات: مظهر ليلي، إتاحة، كلمة سر، وخروج/تبديل حساب بتأكيد. */
export default async function StudentSettingsPage() {
  const student = await requireStudent();
  return (
    <PageShell width="focus">
      <StudentSections variant="bar" className="mt-4" />
      <PageHeader icon={Settings} demoIcon="gear" tone="teal" title="الإعدادات"
        description="تحكم في حسابك وتنبيهاتك." className="mt-5" />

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
      <section className="card mt-5 p-4 sm:p-5" aria-label="المظهر والإتاحة">
        <h2 className="text-base font-extrabold text-ink">المظهر والإتاحة</h2>
        <p className="mt-1 text-sm leading-7 text-ink-soft">
          الوضع الليلي، وحجم الخط، والتباين، وتقليل الحركة — بتتحفظ على جهازك وتتطبق فورًا.
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          <ThemeToggle />
          <AccessibilitySettings hideLabel={false} />
        </div>
      </section>

      <section className="card mt-4 p-4 sm:p-5" aria-label="كلمة السر">
        <h2 className="text-base font-extrabold text-ink">كلمة السر</h2>
        <p className="mt-1 text-sm leading-7 text-ink-soft">
          عيّن كلمة سر أو غيّرها لبريدك المسجل{student.email ? <> (<span dir="ltr">{student.email}</span>)</> : null}.
        </p>
        <div className="mt-4"><StudentPasswordForm email={student.email} /></div>
      </section>

      <section className="card mt-4 p-4 sm:p-5" aria-label="جلستك وحسابك">
        <h2 className="text-base font-extrabold text-ink">جلستك وحسابك</h2>
        <p className="mt-1 text-sm leading-7 text-ink-soft">
          جلستك دائمة على جهازك. الخروج بينهي الجلسة ويرجعك للصفحة الرئيسية،
          وتبديل الحساب بيخرجك عشان تدخل بحساب تاني. بيانات صفك في{" "}
          <Link href="/student/profile" className="link-quiet">ملفي الدراسي</Link>.
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          <StudentSignOut label="تبديل حساب" />
          <StudentSignOut />
        </div>
      </section>
    </PageShell>
  );
}
