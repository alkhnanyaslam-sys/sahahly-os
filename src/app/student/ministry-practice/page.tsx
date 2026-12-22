import type { Metadata } from "next";
import StudentSections from "@/components/student/StudentSections";
import { ministryCounts } from "@/lib/ministry-counts";
import { withTimeout } from "@/lib/perf-cache";
import MinistryPracticeClient from "@/components/student/MinistryPracticeClient";
import { getStudentContext } from "@/lib/student-auth";
import { personalizationFor, subjectInPersonalization } from "@/lib/student-personalization";
import { redirect } from "next/navigation";

export const metadata: Metadata = { title: "تدريب على أسئلة الوزارة" };
export const dynamic = "force-dynamic";

export default async function MinistryPracticePage() {
  // الوزارة مفتوحة للكل (قرار 21 ديسمبر): مفيش requireStudent هنا عن قصد.
  // الصفحة بتقرا بعدد الأسئلة بس؛ نص السؤال بييجي من الـAPI اللي بيسمح بالزائر.
  // الأعداد من كاش مشترك ٣٠ دقيقة (lib/ministry-counts) بمهلة وفallback
  // بدل مسح متسلسل بيعلّق الصفحة >٢٥ ثانية تحت ضغط قاعدة البيانات.
  const [allSubjects, student] = await Promise.all([
    withTimeout(ministryCounts(), 12000, []),
    withTimeout(getStudentContext(), 5000, null),
  ]);
  // الزائر يشوف الكل (قرار المالك)، والمسجل يشوف مواد مساره بس.
  let subjects = allSubjects;
  if (student) {
    const personalization = await personalizationFor(student.userId);
    if (!personalization.complete) redirect("/student/track");
    subjects = allSubjects.filter((item) =>
      subjectInPersonalization(personalization, item.subject)
    );
  }

  return (
    <main className="mx-auto max-w-2xl space-y-4 px-4 py-6">
      <StudentSections variant="bar" />
      <header>
        <h1 className="text-2xl font-extrabold tracking-tight text-ink">تدريب على أسئلة الوزارة</h1>
        <p className="mt-1 text-sm leading-7 text-ink-soft">
          أسئلة امتحانات الوزارة الرسمية، بمفاتيح الإجابة الرسمية.
        </p>
        <p className="mt-1 text-caption leading-7 text-ink-muted">
          الأسئلة من أوراق الوزارة المنشورة، والإجابة اللي بتتصحح بيها هي إجابة نموذج الوزارة نفسه.
        </p>
      </header>
      {subjects.length === 0 ? (
        <p className="empty-state text-sm leading-7">
          جاري الإضافة.
        </p>
      ) : (
        <MinistryPracticeClient subjects={subjects} />
      )}
    </main>
  );
}
