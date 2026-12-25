import type { Metadata } from "next";
import StudentSections from "@/components/student/StudentSections";
import { PageHeader, PageShell } from "@/components/student/StudentUI";
import { Landmark } from "lucide-react";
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
    <PageShell>
      <StudentSections variant="bar" />
      <PageHeader
          icon={Landmark} demoIcon="landmark"
          tone="blue"
          title="تدريب على أسئلة الوزارة"
          description="أسئلة رسمية ومنصات الوزارة، مصنفة بالمادة والفصل."
          className="mt-5"
        />
        <p className="small muted" style={{ marginBottom: "1rem" }}>
          المصدر: أسئلة وزارة التربية والتعليم والمنصات الرسمية فقط، والإجابة اللي بتتصحح بيها هي إجابة نموذج الوزارة نفسه.
        </p>
      {subjects.length === 0 ? (
        <section className="card"><div className="empty">
          جاري الإضافة.
        </div></section>
      ) : (
        <MinistryPracticeClient subjects={subjects} />
      )}
    </PageShell>
  );
}
