import type { Metadata } from "next";
import StudentSections from "@/components/student/StudentSections";
import { PageHeader, PageShell } from "@/components/student/StudentUI";
import { CalendarRange } from "lucide-react";
import Link from "next/link";
import { createAdminClient } from "@/lib/supabase/server";
import { requireStudent } from "@/lib/student-auth";
import { studentPlanFor } from "@/lib/student-plan";
import { buildWeekPlan } from "@/lib/review-week";
import { toArabicDigits } from "@/lib/utils";
import ReviewWeekClient from "@/components/student/ReviewWeekClient";

export const metadata: Metadata = { title: "جدول المراجعة الأسبوعي" };
export const dynamic = "force-dynamic";

export default async function ReviewWeekPage() {
  const student = await requireStudent();
  const admin = createAdminClient();
  const plan = await studentPlanFor(student.userId);
  const week = await buildWeekPlan(admin, student.userId, plan.plan);

  const doneCount = week.days.reduce((sum, day) => sum + day.sections.filter((s) => s.done).length, 0);

  const weekAgo = new Date();
  weekAgo.setUTCDate(weekAgo.getUTCDate() - 7);
  const [rounds, quizzes] = await Promise.all([
    admin
      .from("exam_rounds")
      .select("id", { count: "exact", head: true })
      .eq("user_id", student.userId)
      .gte("created_at", weekAgo.toISOString()),
    admin
      .from("quiz_sessions")
      .select("id", { count: "exact", head: true })
      .eq("user_id", student.userId)
      .gte("created_at", weekAgo.toISOString()),
  ]);

  return (
    <PageShell>
      <StudentSections variant="bar" />
      <PageHeader
          icon={CalendarRange} demoIcon="refresh"
          tone="blue"
          title="جدول المراجعة"
          description="مراجعة متباعدة ذكية: بنفكرك بالدرس قبل ما تنساه."
          className="mt-5"
        />
        <p className="small muted" style={{ marginBottom: "1rem" }}>
          باقتك: {plan.label} · الأقسام الظاهرة: {toArabicDigits(week.visibleSections)}
          {week.cap === null ? " · بلا حد" : ` من ${toArabicDigits(week.cap)} كحد أقصى`}
        </p>

      {week.totalSections === 0 ? (
        <section className="card">
          <div className="empty">
          <b>لسه مفيش أقسام</b>
          <p className="small">
            ارفع ملف PDF في «موادي»، وأول ما يتقرا بيتقسم لأجزاء وتظهر هنا موزّعة على الأسبوع.
          </p>
          <Link href="/student/material" className="btn" style={{ marginTop: ".8rem", textDecoration: "none" }}>
            ارفع ملف
          </Link>
          </div>
        </section>
      ) : (
        <ReviewWeekClient days={week.days} />
      )}

      {week.lockedCount > 0 ? (
        <p className="warn-strip" style={{ marginTop: "1rem" }}>
          عندك {toArabicDigits(week.lockedCount)} قسم كمان مش ظاهرين على {plan.label}. الباقة المجانية بتفتح
          10 أقسام، والمذاكرة الذكية بتفتح كل أقسامك.{" "}
          <Link href="/student/billing">
            رقّي باقتك
          </Link>
        </p>
      ) : null}

      {week.weeklyReport ? (
        <section className="card mt">
          <h3>تقرير مستواك الأسبوعي</h3>
          <div className="rows">
            <div className="row-item"><div><b>أقسام خلصتها</b></div><span className="end num">{toArabicDigits(doneCount)} من {toArabicDigits(week.visibleSections)}</span></div>
            <div className="row-item"><div><b>جولات أسئلة امتحان</b></div><span className="end num">{toArabicDigits(rounds.count ?? 0)}</span></div>
            <div className="row-item"><div><b>كويزات</b></div><span className="end num">{toArabicDigits(quizzes.count ?? 0)}</span></div>
          </div>
          {week.crossSubject ? (
            <p className="tiny muted" style={{ marginTop: ".5rem" }}>
              العرض متقاطع بين كل موادك، زي ما معسكر التفوق بيوعد.
            </p>
          ) : null}
        </section>
      ) : null}
    </PageShell>
  );
}
