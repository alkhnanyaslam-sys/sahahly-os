import type { Metadata } from "next";
import Link from "next/link";
import { BookOpenCheck, CalendarClock, GraduationCap, Sparkles } from "lucide-react";
import { createAdminClient } from "@/lib/supabase/server";
import { requireStudent } from "@/lib/student-auth";
import { formatDateAr, formatScore } from "@/lib/utils";
import ReviewCard from "@/components/students/ReviewCard";
import StudentSignOut from "@/components/student/StudentSignOut";

export const metadata: Metadata = { title: "النهاردة" };
export const dynamic = "force-dynamic";

/**
 * شاشة الطالب الأولى: "أذاكر إيه النهاردة" و"أنا واقف فين".
 * كل سطر هنا مسنود على صف موجود فعلًا؛ ما لا يوجد بياناته لا يُعرض فارغًا.
 */
export default async function StudentTodayPage() {
  const student = await requireStudent();
  const admin = createAdminClient();
  const now = new Date().toISOString();

  const [dueResult, lastQuizResult] = await Promise.all([
    admin
      .from("student_mistakes")
      .select("id", { count: "exact", head: true })
      .eq("user_id", student.userId)
      .lte("last_seen_at", now),
    admin
      .from("quiz_sessions")
      .select("id, subject, score, status, created_at, num_questions")
      .eq("user_id", student.userId)
      .in("status", ["submitted", "expired"])
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);

  const due = dueResult.count ?? 0;
  const lastQuiz = lastQuizResult.data;

  return (
    <main className="mx-auto w-full max-w-md px-4 pb-16 pt-6">
      <header className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold text-ink-muted">{formatDateAr(new Date())}</p>
          <h1 className="mt-1 text-2xl font-bold leading-tight text-ink">
            أهلًا، {student.fullName}
          </h1>
        </div>
        <StudentSignOut />
      </header>

      <section className="mt-6 rounded-card border border-emerald-200/70 bg-emerald-50/60 p-5">
        <p className="flex items-center gap-2 text-xs font-bold text-emerald-800">
          <Sparkles size={14} aria-hidden="true" />
          أذاكر إيه النهاردة
        </p>
        <p className="mt-2 text-xl font-bold text-ink">
          {due > 0 ? `${due} سؤال من أخطائك مستحق للمراجعة` : "لا شيء مستحق الآن"}
        </p>
        <p className="mt-1 text-sm leading-7 text-ink-soft">
          {due > 0
            ? "ابدأ بها قبل أي حاجة جديدة: الخطأ الذي عدت إليه يُثبت، والذي نسيته يعود."
            : "كل سؤال تخطئ فيه يُحفظ ويُعاد عليك في وقته. ذاكر درسًا جديدًا وابدأ كويزًا."}
        </p>
        {due === 0 ? (
          <Link href="/student/quiz/new" className="btn-primary mt-4 w-full py-3">
            <BookOpenCheck size={16} aria-hidden="true" />
            ابدأ كويز جديد
          </Link>
        ) : null}
      </section>

      <div className="mt-4">
        <ReviewCard initialDue={due} />
      </div>

      <section className="mt-4 rounded-card border border-line bg-white p-5">
        <h2 className="text-base font-bold text-ink">أنا واقف فين</h2>
        {lastQuiz ? (
          <div className="mt-3 flex items-center justify-between gap-3">
            <div>
              <p className="text-sm font-semibold text-ink">{lastQuiz.subject}</p>
              <p className="mt-0.5 text-xs text-ink-muted">{formatDateAr(lastQuiz.created_at)}</p>
            </div>
            <p className="text-lg font-bold text-sky-700">
              {formatScore(lastQuiz.score)}
              <span className="text-xs font-semibold text-ink-muted">
                {" "}
                / {lastQuiz.num_questions}
              </span>
            </p>
          </div>
        ) : (
          <p className="mt-3 text-sm leading-7 text-ink-soft">
            لم تُكمل كويزًا بعد. نتيجتك الأولى ستظهر هنا، ومعها نقاط ضعفك.
          </p>
        )}
      </section>

      <section className="mt-4 rounded-card border border-line bg-white p-5">
        <h2 className="flex items-center gap-2 text-base font-bold text-ink">
          <GraduationCap size={17} className="text-sky-600" aria-hidden="true" />
          سنترك
        </h2>
        <p className="mt-2 text-sm leading-7 text-ink-soft">
          حسابك مستقل الآن: كل ما تراجعه هنا يخصك أنت. لو سنترك يعمل على المنصة، اربطه
          بكود السنتر وتظهر درجاتك وحضورك واشتراكك بجوار هذا.
        </p>
        <p className="mt-3 inline-flex items-center gap-1.5 text-xs font-semibold text-ink-muted">
          <CalendarClock size={13} aria-hidden="true" />
          ربط السنتر قادم قريبًا
        </p>
      </section>
    </main>
  );
}
