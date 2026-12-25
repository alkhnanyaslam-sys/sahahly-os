import { redirect } from "next/navigation";
import StudentSections from "@/components/student/StudentSections";
import { PageHeader, PageShell } from "@/components/student/StudentUI";
import { MessagesSquare } from "lucide-react";
import StudentChatClient from "@/components/student/StudentChatClient";
import { personalizationFor } from "@/lib/student-personalization";
import { requireStudent } from "@/lib/student-auth";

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
      <StudentChatClient
        header={
          <>
            <StudentSections variant="bar" />
            <PageHeader
              icon={MessagesSquare} demoIcon="bot"
              tone="violet"
              title="مساعد المذاكرة"
              description="بيجاوب من بنك الأسئلة الموثّق، ومش بيحل أسئلة امتحان شغال."
              className="mt-5"
            />
          </>
        }
        subjects={personalization.subjects.map((s) => s.name)}
        contextLabel={
          personalization.gradeName
            ? `${personalization.gradeName}${personalization.trackName ? ` — ${personalization.trackName}` : ""}`
            : null
        }
        firstName={student.fullName.trim().split(/\s+/)[0]}
      />
    </PageShell>
  );
}
