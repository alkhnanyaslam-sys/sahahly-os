import { redirect } from "next/navigation";
import StudentSections from "@/components/student/StudentSections";
import { PageHeader, PageShell } from "@/components/student/StudentUI";
import { MessagesSquare } from "lucide-react";
import StudentChatClient from "@/components/student/StudentChatClient";
import { personalizationFor } from "@/lib/student-personalization";
import { requireStudent } from "@/lib/student-auth";
import DemoIcon from "@/components/student/DemoIcon";

export const dynamic = "force-dynamic";

/**
 * «مساعد المذاكرة» — شات الطالب المؤسس على بنك الأسئلة المتحقق.
 * المواد المعروضة مواد مسار الطالب بس (تخصيص موحد)، والبوابات كلها
 * بتتنفذ خادميًا في `/api/student/chat` مع كل رسالة.
 */
export default async function StudentChatPage() {
  const student = await requireStudent();
  const personalization = await personalizationFor(student.userId);
  if (!personalization.complete) redirect("/student/track");

  return (
    <PageShell>
      <section className="card mb" id="x-assistant-head">
        <h3>
          <DemoIcon name="bot" /> مدرسك المصري في نظملي
        </h3>
        <p className="card-sub">
          {personalization.gradeName ?? "صفك"}
          {personalization.trackName ? ` — ${personalization.trackName}` : ""} — موادك المفتوحة:{" "}
          {personalization.subjects.map((s) => s.name).join("، ")}. بيشرح خطوة بخطوة بأمثلة
          مصرية، ومش بيخلط مناهج ولا بيكشف إجابة اختبار شغال.
        </p>
      </section>
      <StudentSections variant="bar" />
      <PageHeader
          icon={MessagesSquare} demoIcon="bot"
          tone="violet"
          title="مساعد المذاكرة"
          description="بيجاوب من بنك الأسئلة الموثّق، ومش بيحل أسئلة امتحان شغال."
          className="mt-5"
        />
      <StudentChatClient
        subjects={personalization.subjects.map((s) => s.name)}
        contextLabel={
          personalization.gradeName
            ? `${personalization.gradeName}${personalization.trackName ? ` — ${personalization.trackName}` : ""}`
            : null
        }
      />
    </PageShell>
  );
}
