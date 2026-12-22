import type { Metadata } from "next";
import { createAdminClient } from "@/lib/supabase/server";
import { requireStudent } from "@/lib/student-auth";
import { studentPlanFor } from "@/lib/student-plan";
import { toArabicDigits } from "@/lib/utils";
import StudyPlanClient from "@/components/student/StudyPlanClient";
import StudentBack from "@/components/student/StudentBack";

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
    <main className="mx-auto max-w-2xl space-y-4 px-4 py-6">
      <div className="mb-3">
        <StudentBack fallback="/student" />
      </div>
      <header>
        <h1 className="text-2xl font-extrabold tracking-tight text-ink">خطط المذاكرة</h1>
        <p className="mt-1 text-sm leading-7 text-ink-soft">
          حدّد يوم الامتحان، وهنجهزلك خطة يوم بيوم من مادتك لحد الامتحان.
        </p>
        {remaining !== null ? (
          <p className="mt-1 text-xs text-ink-muted">
            عندك {toArabicDigits(remaining)} خطة متبقية على {plan.label}.
          </p>
        ) : null}
      </header>
      <StudyPlanClient
        materials={(materials ?? []) as { id: string; file_name: string }[]}
        planLabel={plan.label}
        remaining={remaining}
      />
    </main>
  );
}
