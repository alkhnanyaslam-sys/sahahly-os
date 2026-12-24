import type { Metadata } from "next";
import { UserPlus } from "lucide-react";
import { requireStudent } from "@/lib/student-auth";
import JoinTeacherForm from "@/components/student/JoinTeacherForm";
import StudentSections from "@/components/student/StudentSections";
import { PageHeader, PageShell } from "@/components/student/StudentUI";
import DemoIcon from "@/components/student/DemoIcon";

export const metadata: Metadata = { title: "الانضمام لمدرس" };
export const dynamic = "force-dynamic";

export default async function StudentJoinTeacherPage() {
  await requireStudent();
  return (
    <PageShell width="focus">
      <StudentSections variant="bar" className="mt-4" />
      <PageHeader icon={UserPlus} demoIcon="users" tone="blue" title="الانضمام لمدرس"
        description="المدرس بيشارك معاك كوده الخاص أو رابط إحالته — ادخل الكود هنا أو اختار من المدرسين المتاحين لصفك." className="mt-5" />
      <div className="x-panel" style={{ marginTop: "1rem" }}>
        <h3>
          <DemoIcon name="link" /> عندك رابط انضمام مجموعة؟
        </h3>
        <p className="card-sub">
          المدرس بيبعتلك رابط مجموعته واتساب أو QR في السنتر. افتحه واطلب الانضمام، وهو يوافق من
          عنده. ده غير كود البرومو بتاع الخصم.
        </p>
      </div>
      <section className="card mt-5" aria-label="رابط الدعوة">
        <JoinTeacherForm />
        <p className="mt-4 text-sm leading-7 text-ink-soft">
          معكش رابط؟ اطلبه من مدرسك على واتساب، هو اللي بيولّده من حسابه.
        </p>
      </section>
    </PageShell>
  );
}
