import type { Metadata } from "next";
import { Settings } from "lucide-react";
import { requireStudent } from "@/lib/student-auth";
import AccessibilitySettings from "@/components/AccessibilitySettings";
import ThemeToggle from "@/components/ThemeToggle";
import StudentPasswordForm from "@/components/student/StudentPasswordForm";
import StudentSections from "@/components/student/StudentSections";
import { PageHeader, PageShell } from "@/components/student/StudentUI";
import { AccountSecurityCard, SessionCard } from "@/components/student/DemoBodies";
import { SettingsSwitches } from "@/components/student/DemoControls";

export const metadata: Metadata = { title: "الإعدادات" };
export const dynamic = "force-dynamic";

/** الإعدادات: مظهر ليلي، إتاحة، كلمة سر، وخروج/تبديل حساب بتأكيد. */
export default async function StudentSettingsPage() {
  const student = await requireStudent();
  return (
    <PageShell width="focus">
      <AccountSecurityCard email={student.email} />
      <SessionCard fullName={student.fullName} email={student.email} />
      <StudentSections variant="bar" />
      <PageHeader icon={Settings} demoIcon="gear" tone="teal" title="الإعدادات"
        description="تحكم في حسابك وتنبيهاتك." className="mt-5" />
      <SettingsSwitches />

      <section className="card mt" aria-label="المظهر والإتاحة">
        <h3>المظهر والإتاحة</h3>
        <p className="card-sub">
          الوضع الليلي، وحجم الخط، والتباين، وتقليل الحركة — بتتحفظ على جهازك وتتطبق فورًا.
        </p>
        <div style={{ marginTop: "1rem", display: "flex", flexWrap: "wrap", gap: ".5rem" }}>
          <ThemeToggle />
          <AccessibilitySettings hideLabel={false} />
        </div>
      </section>

      <section className="card mt" id="student-password" aria-label="كلمة السر">
        <h3>كلمة السر</h3>
        <p className="card-sub">
          عيّن كلمة سر أو غيّرها لبريدك المسجل{student.email ? <> (<span dir="ltr">{student.email}</span>)</> : null}.
        </p>
        <div style={{ marginTop: "1rem" }}><StudentPasswordForm email={student.email} /></div>
      </section>
    </PageShell>
  );
}
