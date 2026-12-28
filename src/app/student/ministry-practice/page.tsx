import type { Metadata } from "next";
import StudentSections from "@/components/student/StudentSections";
import { PageHeader, PageShell } from "@/components/student/StudentUI";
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
  const student = await withTimeout(getStudentContext(), 5000, null);
  // الزائر يشوف بركة تالتة القديمة (قرار المالك)، والمسجل مواد
  // مساره وصفّه بس — عدّادات ببُعد الصف من هجرة 062.
  let subjects: { subject: string; count: number }[];
  if (student) {
    const personalization = await personalizationFor(student.userId);
    if (!personalization.complete) redirect("/student/track");
    const allSubjects = await withTimeout(
      ministryCounts(personalization.gradeScope),
      12000,
      []
    );
    subjects = allSubjects.filter((item) =>
      subjectInPersonalization(personalization, item.subject)
    );
  } else {
    subjects = await withTimeout(ministryCounts(), 12000, []);
  }

  return (
    <PageShell>
      <StudentSections variant="bar" />
      <PageHeader demoIcon="landmark"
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
