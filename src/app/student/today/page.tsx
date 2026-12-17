import type { Metadata } from "next";
import Link from "next/link";
import { BookOpenCheck, CalendarDays, FileText, GraduationCap, Sparkles, Wallet } from "lucide-react";
import { createAdminClient } from "@/lib/supabase/server";
import { requireStudent } from "@/lib/student-auth";
import { formatDateAr, formatScore } from "@/lib/utils";
import ReviewCard from "@/components/students/ReviewCard";
import StudentSignOut from "@/components/student/StudentSignOut";
import StudentSections from "@/components/student/StudentSections";

export const metadata: Metadata = { title: "النهاردة" };
export const dynamic = "force-dynamic";

/**
 * شاشة الطالب الأولى: شيء واحد أفعله الآن، ثم موقفي في سطر.
 * لو مفيش أخطاء مستحقة، الشاشة تعرض الخطوة الجاية بدل ثلاث بطاقات فاضية.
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
  const dueLabel =
    due === 1 ? "سؤال واحد" : due === 2 ? "سؤالين" : due <= 10 ? `${formatScore(due)} أسئلة` : `${formatScore(due)} سؤالًا`;
  const lastQuiz = lastQuizResult.data;
  const hasDue = due > 0;

  return (
    <main className="mx-auto w-full max-w-md px-4 pb-16 pt-6 lg:max-w-4xl lg:px-8">
      <header className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold text-ink-muted">{formatDateAr(new Date())}</p>
          <h1 className="mt-1 text-2xl font-bold leading-tight text-ink">
            أهلًا، {student.fullName}
          </h1>
        </div>
        <StudentSignOut />
      </header>

      <StudentSections variant="bar" />

      <div className="mt-6 grid gap-4 lg:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)] lg:items-start">
        <div className="space-y-4">
          {hasDue ? (
            <>
              <section className="rounded-card border border-sky-200/70 bg-sky-50/60 p-5">
                <p className="flex items-center gap-2 text-xs font-bold text-sky-800">
                  <Sparkles size={14} aria-hidden="true" />
                  أذاكر إيه النهاردة
                </p>
                <p className="mt-2 text-xl font-bold leading-snug text-ink">
                  عندك {dueLabel} من أخطائك محتاج مراجعة
                </p>
                <p className="mt-1 text-sm leading-7 text-ink-soft">
                  راجع اللي مستحق قبل أي درس جديد. الخطأ اللي بترجع له بيثبت، واللي بتسيبه بيرجع تاني.
                </p>
              </section>
              <div id="review" className="scroll-mt-20">
                <ReviewCard initialDue={due} />
              </div>
            </>
          ) : (
            <section className="rounded-card border border-sky-200/70 bg-sky-50/60 p-5">
              <p className="flex items-center gap-2 text-xs font-bold text-sky-800">
                <Sparkles size={14} aria-hidden="true" />
                أذاكر إيه النهاردة
              </p>
              <p className="mt-2 text-xl font-bold leading-snug text-ink">
                {lastQuiz ? "مفيش أخطاء مستحقة النهاردة" : "ابدأ بأول كويز ليك"}
              </p>
              <p className="mt-1 text-sm leading-7 text-ink-soft">
                {lastQuiz
                  ? "اعمل كويز على درس جديد، وأي سؤال تغلط فيه هيرجع لك هنا في وقته."
                  : "اختار مادة ودرس، والنظام يجهّز لك أسئلة قصيرة. أول ما تغلط في سؤال، هيتحفظ ويرجع لك للمراجعة."}
              </p>
              <div className="mt-4 flex flex-col gap-2 sm:flex-row">
                <Link href="/student/quiz/new" className="btn-student flex-1 py-3">
                  <BookOpenCheck size={16} aria-hidden="true" />
                  ابدأ كويز جديد
                </Link>
                <Link href="/student/camp" className="btn-secondary flex-1 py-3">
                  <CalendarDays size={16} aria-hidden="true" />
                  اعمل خطة لحد الامتحان
                </Link>
                <Link href="/student/material" className="btn-secondary flex-1 py-3">
                  <FileText size={16} aria-hidden="true" />
                  ارفع مذكرة
                </Link>
                <Link href="/student/payments" className="btn-secondary flex-1 py-3">
                  <Wallet size={16} aria-hidden="true" />
                  المدفوعات
                </Link>
              </div>
            </section>
          )}
        </div>

        <aside className="space-y-4">
          {lastQuiz ? (
            <section className="rounded-card border border-line bg-white p-5">
              <h2 className="text-base font-bold text-ink">أنا واقف فين</h2>
              <p className="mt-3 text-sm font-semibold text-ink">{lastQuiz.subject}</p>
              <p className="mt-1 text-2xl font-bold text-sky-700">
                {formatScore(lastQuiz.score)} من {formatScore(lastQuiz.num_questions)}
              </p>
              <p className="mt-1 text-xs text-ink-muted">{formatDateAr(lastQuiz.created_at)}</p>
              {hasDue ? (
                <Link
                  href="/student/quiz/new"
                  className="tap mt-3 gap-1.5 text-sm font-semibold text-sky-700 hover:text-sky-800"
                >
                  <BookOpenCheck size={15} aria-hidden="true" />
                  ابدأ كويز جديد
                </Link>
              ) : null}
            </section>
          ) : null}

          <p className="flex items-start gap-2 rounded-card bg-surface-muted p-4 text-xs leading-6 text-ink-muted">
            <GraduationCap size={15} className="mt-0.5 shrink-0 text-sky-700" aria-hidden="true" />
            <span>
              حسابك مستقل، وكل اللي بتراجعه هنا بيخصك لوحدك. ربط السنتر لسه مش متاح، ولما يفتح هتشوف
              درجاتك وحضورك واشتراكك هنا.
            </span>
          </p>
        </aside>
      </div>
    </main>
  );
}
