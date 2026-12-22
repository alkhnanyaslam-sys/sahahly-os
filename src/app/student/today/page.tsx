import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, BookOpenCheck, CalendarDays, FileText, RotateCcw, Sparkles, Wallet } from "lucide-react";
import { createAdminClient } from "@/lib/supabase/server";
import { requireStudent } from "@/lib/student-auth";
import { formatDateAr, formatScore, subjectLabel, dueReviewSentence } from "@/lib/utils";
import StudentSignOut from "@/components/student/StudentSignOut";
import StudentSections from "@/components/student/StudentSections";
import StudentBell from "@/components/student/StudentBell";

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
      .eq("status", "submitted")
      .not("score", "is", null)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);

  const { data: studentRow } = await admin
    .from("students")
    .select("id")
    .eq("portal_user_id", student.userId)
    .maybeSingle<{ id: string }>();

  const lessons = studentRow
    ? ((await (
        admin.from("student_lessons") as unknown as {
          select: (columns: string) => {
            eq: (column: string, value: string) => {
              order: (column: string, options: { ascending: boolean }) => Promise<{
                data: { id: string; subject: string; starts_at: string; duration_minutes: number; place: string | null; weekday: number }[] | null;
              }>;
            };
          };
        }
      )
        .select("id, subject, starts_at, duration_minutes, place, weekday")
        .eq("student_id", studentRow.id)
        .order("starts_at", { ascending: true })).data ?? [])
    : [];

  // الجدول مخزّن بالسبت = 0، وgetDay بيبدأ بالأحد = 0.
  const todayIndex = (new Date().getDay() + 1) % 7;
  const todayLessons = lessons.filter((lesson) => lesson.weekday === todayIndex);
  const nextLesson = lessons.find((lesson) => lesson.weekday !== todayIndex) ?? null;

  const due = dueResult.count ?? 0;
  const dueLabel = dueReviewSentence(due);
  const lastQuiz = lastQuizResult.data;
  const hasDue = due > 0;

  return (
    <main className="mx-auto w-full max-w-md px-4 pb-16 pt-6 lg:max-w-4xl lg:px-8">
      <StudentSections variant="bar" className="mt-4" />
      <header className="flex items-start justify-between gap-3">
        <div>
          <p className="text-caption font-semibold text-ink-muted">
            {formatDateAr(new Date().toISOString())}
          </p>
          <h1 className="mt-1 text-2xl font-extrabold leading-tight tracking-tight text-ink">
            أهلًا يا {student.fullName.trim()}
          </h1>
        </div>
        <div className="flex items-center gap-2">
          <StudentBell userId={student.userId} />
                  </div>
      </header>


      <div className="mt-6 grid gap-4 lg:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)] lg:items-start">
        <div className="space-y-4">
          <section className="panel relative overflow-hidden p-5 sm:p-6">
            <span aria-hidden="true" className="absolute inset-y-0 right-0 w-1 bg-sky-600" />
            <p className="flex items-center gap-2 text-xs font-bold text-sky-700">
              <Sparkles size={14} aria-hidden="true" />
              أذاكر إيه النهاردة
            </p>
            <p className="mt-2 text-xl font-extrabold leading-snug text-ink sm:text-2xl">
              {hasDue ? dueLabel : lastQuiz ? "مفيش أخطاء مستحقة النهاردة" : "ابدأ بأول كويز ليك"}
            </p>
            <p className="mt-2 text-body leading-8 text-ink-soft">
              {hasDue
                ? "راجع اللي مستحق قبل أي درس جديد. الخطأ اللي بترجع له بيثبت، واللي بتسيبه بيرجع تاني."
                : lastQuiz
                  ? "اعمل كويز على درس جديد، وأي سؤال تغلط فيه هيرجع لك هنا في وقته."
                  : "اختار مادة ودرس، والنظام يجهّز لك أسئلة قصيرة. أول ما تغلط في سؤال، هيتحفظ ويرجع لك للمراجعة."}
            </p>

            {hasDue ? null : (
              <div className="mt-5 grid gap-2 sm:grid-cols-2">
                <Link href="/student/quiz/new" className="btn-student py-3">
                  <BookOpenCheck size={16} aria-hidden="true" />
                  ابدأ كويز جديد
                </Link>
                <Link href="/student/camp" className="btn-secondary py-3">
                  <CalendarDays size={16} aria-hidden="true" />
                  خطة لحد الامتحان
                </Link>
                <Link href="/student/material" className="btn-secondary py-3">
                  <FileText size={16} aria-hidden="true" />
                  ارفع مذكرة
                </Link>
                <Link href="/student/payments" className="btn-secondary py-3">
                  <Wallet size={16} aria-hidden="true" />
                  المدفوعات
                </Link>
              </div>
            )}
          </section>

          {hasDue ? (
            // «أخطائي» بقت صفحة لوحدها بدل جزء في نص «النهاردة»: القسم في
            // قايمة الأقسام، ولازم يفتح صفحته هو (٢٢ ديسمبر).
            <Link
              href="/student/mistakes"
              className="card card-hover flex items-center justify-between gap-3 px-4 py-3.5"
            >
              <div className="min-w-0">
                <p className="text-[11px] font-bold uppercase tracking-[0.1em] text-ink-muted">أخطائي</p>
                <p className="mt-1 text-sm font-bold text-ink">{dueLabel}</p>
                <p className="mt-0.5 text-caption text-ink-muted">افتح المراجعة وأصلّح غلطاتك</p>
              </div>
              <span className="tile shrink-0">
                <RotateCcw size={18} aria-hidden="true" />
              </span>
            </Link>
          ) : null}

          <Link
            href="/student/lessons"
            className="card card-hover flex items-center justify-between gap-3 px-4 py-3.5"
          >
            <div className="min-w-0">
              <p className="text-[11px] font-bold uppercase tracking-[0.1em] text-ink-muted">
                دروس النهاردة
              </p>
              {todayLessons.length ? (
                <p className="mt-1 text-sm font-bold text-ink">
                  {todayLessons[0]!.subject} · {todayLessons[0]!.starts_at.slice(0, 5)}
                  {todayLessons[0]!.place ? ` · ${todayLessons[0]!.place}` : ""}
                  {todayLessons.length > 1 ? ` (+${todayLessons.length - 1})` : ""}
                </p>
              ) : (
                <p className="mt-1 text-sm font-bold text-ink">
                  {nextLesson ? `مفيش درس النهاردة · الجاي ${nextLesson.subject}` : "مفيش دروس مسجلة"}
                </p>
              )}
            </div>
            <span className="tile shrink-0">
              <CalendarDays size={18} aria-hidden="true" />
            </span>
          </Link>
        </div>

        <aside className="space-y-4">
          {lastQuiz ? (
            <section className="card p-5">
              <h2 className="text-xs font-bold uppercase tracking-[0.1em] text-ink-muted">
                أنا واقف فين
              </h2>
              <p className="mt-3 text-sm font-semibold text-ink">{subjectLabel(lastQuiz.subject)}</p>
              <p className="mt-1 text-3xl font-extrabold leading-none tracking-tight text-ink">
                {formatScore(lastQuiz.score)}
                <span className="text-base font-bold text-ink-muted"> من {formatScore(lastQuiz.num_questions)}</span>
              </p>
              <p className="mt-2 text-xs text-ink-muted">{formatDateAr(lastQuiz.created_at)}</p>
              <Link href="/student/quiz/new" className="link-quiet mt-4">
                ابدأ كويز جديد
                <ArrowLeft size={15} aria-hidden="true" />
              </Link>
            </section>
          ) : null}

          {hasDue ? (
            <section className="card p-5">
              <h2 className="text-xs font-bold uppercase tracking-[0.1em] text-ink-muted">مراجعة سريعة</h2>
              <p className="mt-2 text-body leading-7 text-ink-soft">
                المراجعة أقصر من درس جديد، وبتثبّت اللي فات. ابدأ باللي فوق.
              </p>
            </section>
          ) : null}
        </aside>
      </div>
    </main>
  );
}
