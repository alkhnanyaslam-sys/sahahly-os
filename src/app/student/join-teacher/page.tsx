import type { Metadata } from "next";
import { UserPlus } from "lucide-react";
import { requireStudent } from "@/lib/student-auth";
import JoinTeacherForm from "@/components/student/JoinTeacherForm";
import StudentSections from "@/components/student/StudentSections";
import { PageHeader, PageShell } from "@/components/student/StudentUI";

export const metadata: Metadata = { title: "الانضمام لمدرس" };
export const dynamic = "force-dynamic";

export default async function StudentJoinTeacherPage() {
  await requireStudent();
  return (
    <PageShell width="focus">
      <StudentSections variant="bar" className="mt-4" />
      <PageHeader icon={UserPlus} tone="blue" title="الانضمام لمدرس"
        description="مدرسك بيبعت لك رابط دعوة خاص بمجموعته. الصقه هنا وهيتربط حسابك بيه، وتظهر دروسه وواجباته عندك." className="mt-5" />
      <section className="card mt-5 p-4 sm:p-5" aria-label="رابط الدعوة">
        <JoinTeacherForm />
        <p className="mt-4 text-sm leading-7 text-ink-soft">
          معكش رابط؟ اطلبه من مدرسك على واتساب، هو اللي بيولّده من حسابه.
        </p>
      </section>
    </PageShell>
  );
}
