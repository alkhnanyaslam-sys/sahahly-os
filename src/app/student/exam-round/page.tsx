import type { Metadata } from "next";
import StudentSections from "@/components/student/StudentSections";
import { PageHeader, PageShell } from "@/components/student/StudentUI";
import { Timer } from "lucide-react";
import { createAdminClient } from "@/lib/supabase/server";
import { requireStudent } from "@/lib/student-auth";
import { studentPlanFor } from "@/lib/student-plan";
import { bankSubjects } from "@/lib/question-bank";
import ExamRoundClient from "@/components/student/ExamRoundClient";
import { withTimeout } from "@/lib/perf-cache";
import { redirect } from "next/navigation";
import { personalizationFor, subjectInPersonalization } from "@/lib/student-personalization";

export const metadata: Metadata = { title: "جولات أسئلة الامتحان" };
export const dynamic = "force-dynamic";

export default async function ExamRoundPage() {
  const student = await requireStudent();
  const admin = createAdminClient();
  const [plan, allSubjects, personalization] = await Promise.all([
    studentPlanFor(student.userId),
    withTimeout(bankSubjects(admin), 12000, []),
    personalizationFor(student.userId),
  ]);
  if (!personalization.complete) redirect("/student/track");
  const subjects = allSubjects.filter((item) =>
    subjectInPersonalization(personalization, item.subject)
  );

  const dayStart = new Date();
  dayStart.setUTCHours(0, 0, 0, 0);
  const { count: usedToday } = await admin
    .from("exam_rounds")
    .select("id", { count: "exact", head: true })
    .eq("user_id", student.userId)
    .gte("created_at", dayStart.toISOString())
    .abortSignal(AbortSignal.timeout(5000));

  const remaining =
    plan.limits.examRoundsPerDay === null
      ? null
      : Math.max(0, plan.limits.examRoundsPerDay - (usedToday ?? 0));

  return (
    <PageShell>
      <StudentSections variant="bar" />
      <PageHeader
          icon={Timer} demoIcon="trophy"
          tone="violet"
          title="جولة امتحان"
          description="محاكاة كاملة للامتحان: زمن حقيقي، أسئلة مخلوطة، ونتيجة فورية."
          className="mt-5"
        />
      <ExamRoundClient subjects={subjects} remaining={remaining} planLabel={plan.label} />
    </PageShell>
  );
}
