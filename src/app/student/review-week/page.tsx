import type { Metadata } from "next";
import Link from "next/link";
import { createAdminClient } from "@/lib/supabase/server";
import { requireStudent } from "@/lib/student-auth";
import { studentPlanFor } from "@/lib/student-plan";
import { buildWeekPlan } from "@/lib/review-week";
import { toArabicDigits } from "@/lib/utils";
import ReviewWeekClient from "@/components/student/ReviewWeekClient";
import StudentBack from "@/components/student/StudentBack";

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
    <main className="mx-auto max-w-2xl space-y-4 px-4 py-6">
      <div className="mb-3">
        <StudentBack fallback="/student" />
      </div>
      <header>
        <h1 className="text-2xl font-extrabold tracking-tight text-ink">جدول المراجعة الأسبوعي</h1>
        <p className="mt-1 text-sm leading-7 text-ink-soft">
          أسبوعك من مادتك إنت، موزّع على الأيام. علّم الجزء اللي خلصته وهيفضل محفوظ.
        </p>
        <p className="mt-2 text-xs font-semibold text-ink-muted">
          باقتك: {plan.label} · الأقسام الظاهرة: {toArabicDigits(week.visibleSections)}
          {week.cap === null ? " · بلا حد" : ` من ${toArabicDigits(week.cap)} كحد أقصى`}

        </p>
      </header>

      {week.totalSections === 0 ? (
        <section className="rounded-card border border-line bg-white p-5">
          <p className="text-sm leading-7 text-ink-soft">
            لسه مفيش أقسام. ارفع ملف PDF في «موادي»، وأول ما يتقرا بيتقسم لأجزاء وتظهر هنا موزّعة على الأسبوع.
          </p>
          <Link href="/student/material" className="btn-student mt-3 inline-flex px-5 py-2.5">
            ارفع ملف
          </Link>
        </section>
      ) : (
        <ReviewWeekClient days={week.days} />
      )}

      {week.lockedCount > 0 ? (
        <p className="rounded-card border border-line bg-surface-muted p-4 text-xs leading-6 text-ink-soft">
          عندك {toArabicDigits(week.lockedCount)} قسم كمان مش ظاهرين على {plan.label}. الباقة المجانية بتفتح
          10 أقسام، والمذاكرة الذكية بتفتح كل أقسامك.{" "}
          <Link href="/student/subscription" className="font-bold text-sky-700">
            رقّي باقتك
          </Link>
        </p>
      ) : null}

      {week.weeklyReport ? (
        <section className="rounded-card border border-line bg-white p-4">
          <h2 className="text-sm font-bold text-ink">تقرير مستواك الأسبوعي</h2>
          <ul className="mt-2 space-y-1 text-xs leading-6 text-ink-soft">
            <li>أقسام خلصتها: {toArabicDigits(doneCount)} من {toArabicDigits(week.visibleSections)}</li>
            <li>جولات أسئلة امتحان: {toArabicDigits(rounds.count ?? 0)}</li>
            <li>كويزات: {toArabicDigits(quizzes.count ?? 0)}</li>
          </ul>
          {week.crossSubject ? (
            <p className="mt-2 text-[11px] text-ink-muted">
              العرض متقاطع بين كل موادك، زي ما معسكر التفوق بيوعد.
            </p>
          ) : null}
        </section>
      ) : null}
    </main>
  );
}
