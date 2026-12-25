import type { Metadata } from "next";
import StudentSections from "@/components/student/StudentSections";
import { PageHeader, PageShell } from "@/components/student/StudentUI";
import { Route } from "lucide-react";
import { createAdminClient } from "@/lib/supabase/server";
import { requireStudent } from "@/lib/student-auth";
import { studentPlanFor } from "@/lib/student-plan";
import { toArabicDigits } from "@/lib/utils";
import StudyPlanClient from "@/components/student/StudyPlanClient";

export const metadata: Metadata = { title: "خطط المذاكرة" };
export const dynamic = "force-dynamic";

export default async function StudyPlanPage() {
  const student = await requireStudent();
  const admin = createAdminClient();
  const plan = await studentPlanFor(student.userId);

  const { data: materials } = await admin
    .from("student_materials")
    .select("id, file_name")
    .eq("user_id", student.userId)
    .order("created_at", { ascending: false })
    .limit(20);

  const monthly = plan.plan !== "free";
  const since = new Date();
  if (monthly) {
    since.setUTCDate(1);
    since.setUTCHours(0, 0, 0, 0);
  } else {
    since.setTime(0);
  }
  const { count } = await admin
    .from("study_plans")
    .select("id", { count: "exact", head: true })
    .eq("user_id", student.userId)
    .gte("created_at", since.toISOString());

  const remaining =
    plan.limits.studyPlansPerMonth === null
      ? null
      : Math.max(0, plan.limits.studyPlansPerMonth - (count ?? 0));

  return (
    <PageShell>
      <StudentSections variant="bar" />
      <PageHeader
          icon={Route} demoIcon="calendar"
          tone="violet"
          title="خطط المذاكرة"
          description="خطة الأسبوع دي مبنية على تقدمك وموعد امتحانك."
          className="mt-5"
        />
        {remaining !== null ? (
          <p className="small muted" style={{ marginBottom: "1rem" }}>
            عندك {toArabicDigits(remaining)} خطة متبقية على {plan.label}.
          </p>
        ) : null}
      <StudyPlanClient
        materials={(materials ?? []) as { id: string; file_name: string }[]}
        planLabel={plan.label}
        remaining={remaining}
      />
    </PageShell>
  );
}
