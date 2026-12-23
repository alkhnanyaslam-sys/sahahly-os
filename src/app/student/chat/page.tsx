import { redirect } from "next/navigation";
import StudentSections from "@/components/student/StudentSections";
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
    <div className="mx-auto max-w-page px-4 py-6 sm:px-6">
      <StudentSections variant="bar" className="mb-5" />
      <header className="mb-4">
        <h1 className="text-xl font-extrabold text-ink">مساعد المذاكرة</h1>
        <p className="mt-1 text-sm leading-7 text-ink-soft">
          اسأل عن درس أو سؤال من موادك، والإجابة تيجي من بنك الأسئلة المتحقق بشرحها
          المخزّن. لو مفيش إجابة موثوقة، المساعد هيقولك كده صراحة.
        </p>
      </header>
      <StudentChatClient
        subjects={personalization.subjects.map((s) => s.name)}
        contextLabel={
          personalization.gradeName
            ? `${personalization.gradeName}${personalization.trackName ? ` — ${personalization.trackName}` : ""}`
            : null
        }
      />
    </div>
  );
}
