import type { Metadata } from "next";
import Link from "next/link";
import { AlertTriangle, BookOpenCheck, CalendarDays, Repeat2, Tent } from "lucide-react";
import { createAdminClient } from "@/lib/supabase/server";
import { requireStudent } from "@/lib/student-auth";
import { formatDateAr, formatScore } from "@/lib/utils";
import { buildCampPlan, type CampTopic } from "@/lib/camp";
import ExamDateForm from "@/components/students/ExamDateForm";
import StudentSignOut from "@/components/student/StudentSignOut";
import StudentSections from "@/components/student/StudentSections";
import { subjectLabel } from "@/lib/utils";
import StudentBell from "@/components/student/StudentBell";

export const metadata: Metadata = { title: "المعسكر" };
export const dynamic = "force-dynamic";

/**
 * المعسكر: خطة يوم بيوم من أقرب امتحان لكل مادة، مبنية على أخطاء الطالب فعلًا.
 * لو البيانات مش كفاية، الصفحة تقول كده وتقترح خطوة واحدة، مش خطة من الهوا.
 */
export default async function CampPage() {
  const student = await requireStudent();
  const admin = createAdminClient();
  const now = new Date().toISOString();

  const [examResult, mistakesResult, quizResult] = await Promise.all([
    admin
      .from("student_exam_dates")
      .select("subject, exam_on")
      .eq("user_id", student.userId)
      .order("exam_on", { ascending: true }),
    admin
      .from("student_mistakes")
      .select("subject, topic, times_wrong, times_right, last_seen_at")
      .eq("user_id", student.userId),
    admin
      .from("quiz_sessions")
      .select("subject, status, created_at")
      .eq("user_id", student.userId)
      .in("status", ["submitted", "expired"]),
  ]);

  const exams = examResult.data ?? [];
  const mistakes = mistakesResult.data ?? [];
  const finishedQuizzes = quizResult.data ?? [];

  // تجميع الأخطاء لكل (مادة، موضوع): كم مرة غلط، وكم مرة صح بعدها، والمستحق الآن.
  const topicMap = new Map<string, CampTopic>();
  for (const row of mistakes) {
    const subject = row.subject as string;
    const topic = ((row.topic as string | null) ?? "من غير درس محدد").trim();
    const key = `${subject}::${topic}`;
    const current =
      topicMap.get(key) ?? { subject, topic, wrongs: 0, rights: 0, dueNow: 0 };
    current.wrongs += row.times_wrong ?? 0;
    current.rights += row.times_right ?? 0;
    if ((row.last_seen_at as string) <= now) current.dueNow += 1;
    topicMap.set(key, current);
  }
  const topics = [...topicMap.values()];

  const subjectsWithData = [...new Set([...mistakes.map((m) => m.subject as string), ...finishedQuizzes.map((q) => q.subject as string)])];

  // أقرب امتحان قادم لكل مادة؛ لو فيه أكتر من موعد في نفس المادة نأخذ الأقرب.
  const nearest = new Map<string, string>();
  for (const row of exams) {
    const subject = row.subject as string;
    const examOn = row.exam_on as string;
    const current = nearest.get(subject);
    if (!current || examOn < current) nearest.set(subject, examOn);
  }

  const plans = [...nearest.entries()]
    .map(([subject, examOn]) =>
      buildCampPlan({
        exam: { subject, examOn },
        topics,
        today: new Date(),
        hasFinishedQuiz: finishedQuizzes.some((q) => q.subject === subject),
      })
    )
    .sort((a, b) => a.daysLeft - b.daysLeft);

  const upcoming = plans.filter((p) => p.state !== "exam-passed");
  const past = plans.filter((p) => p.state === "exam-passed");

  return (
    <main className="mx-auto w-full max-w-md px-4 pb-16 pt-6 lg:max-w-4xl lg:px-8">
      <header className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold text-sky-800">المعسكر</p>
          <h1 className="mt-1 text-2xl font-bold leading-tight text-ink">
            خطتك لحد الامتحان
          </h1>
        </div>
        <div className="flex items-center gap-2">
          <StudentBell userId={student.userId} />
          <StudentSignOut />
        </div>
      </header>

      <StudentSections variant="bar" />

      <section className="mt-5 rounded-card border border-sky-200/70 bg-sky-50/60 p-5">
        <h2 className="flex items-center gap-2 text-sm font-bold text-sky-900">
          <CalendarDays size={16} aria-hidden="true" />
          مواعيد امتحاناتك
        </h2>
        <p className="mt-1 text-xs leading-6 text-ink-soft">
          حط تاريخ امتحان كل مادة، والمعسكر يوزّع اللي محتاج تراجعه على الأيام الباقية.
        </p>
        <div className="mt-3">
          <ExamDateForm subjects={subjectsWithData} exams={exams} />
        </div>
      </section>

      {upcoming.length === 0 && past.length === 0 ? (
        <section className="mt-4 rounded-card border border-line bg-white p-5">
          <h2 className="flex items-center gap-2 text-base font-bold text-ink">
            <Tent size={17} className="text-sky-700" aria-hidden="true" />
            لسه مفيش خطة
          </h2>
          <p className="mt-2 text-sm leading-7 text-ink-soft">
            حدّد موعد امتحان واحد على الأقل، وأول ما يبقى عندك أخطاء مسجلة هنبني الخطة عليها. مفيش خطة
            من غير بيانات، ومش هنألّف لك مواضيع مش من شغلك.
          </p>
        </section>
      ) : null}

      <div className="mt-4 space-y-4">
        {upcoming.map((plan) => (
          <section key={subjectLabel(plan.subject)} className="rounded-card border border-line bg-white p-5">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="text-lg font-bold text-ink">{subjectLabel(plan.subject)}</h2>
              <p className="text-xs font-semibold text-ink-muted">
                {formatDateAr(plan.examOn)}
                {plan.state === "exam-today" ? " · الامتحان النهاردة" : ` · باقي ${formatScore(plan.daysLeft)} يوم`}
              </p>
            </div>

            {plan.state === "exam-today" ? (
              <p className="mt-3 text-sm leading-7 text-ink-soft">
                الامتحان النهاردة، مفيش وقت لخطة. راجع أخطاءك المستحقة بس، وخلاص.
              </p>
            ) : plan.state === "thin-data" ? (
              <div className="mt-3 rounded-xl bg-amber-50 p-3">
                <p className="flex items-center gap-2 text-sm font-bold text-amber-900">
                  <AlertTriangle size={15} aria-hidden="true" />
                  البيانات مش كفاية لخطة
                </p>
                <p className="mt-1 text-sm leading-7 text-ink-soft">
                  عندك {formatScore(plan.daysLeft)} يوم، لكن لسه مفيش عندنا أخطاء كفاية في {subjectLabel(plan.subject)} عشان
                  نعرف تراجع إيه. اعمل كويز قصير، وبعدها الخطة تتبني على أخطائك الحقيقية.
                </p>
                <Link href="/student/quiz/new" className="btn-student mt-3 px-5 py-2.5">
                  <BookOpenCheck size={16} aria-hidden="true" />
                  ابدأ كويز في {subjectLabel(plan.subject)}
                </Link>
              </div>
            ) : (
              <>
                <ol className="mt-4 space-y-2">
                  {plan.days.map((day) => (
                    <li key={day.date} className="flex gap-3 rounded-xl bg-surface-muted p-3">
                      <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-sky-600 text-xs font-bold text-white">
                        {formatScore(day.dayNumber)}
                      </span>
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-ink-muted">{formatDateAr(day.date)}</p>
                        {day.topics.length > 0 ? (
                          <p className="mt-0.5 text-sm font-semibold leading-6 text-ink">
                            {day.topics.join(" · ")}
                          </p>
                        ) : null}
                        {day.note ? <p className="mt-0.5 text-xs text-ink-muted">{day.note}</p> : null}
                      </div>
                    </li>
                  ))}
                </ol>

                <div className="mt-4 flex flex-wrap gap-2">
                  <Link href="/student/today" className="btn-student px-5 py-2.5">
                    <Repeat2 size={16} aria-hidden="true" />
                    راجع أخطاءك
                  </Link>
                  <Link href="/student/quiz/new" className="btn-secondary px-5 py-2.5">
                    <BookOpenCheck size={16} aria-hidden="true" />
                    كويز على درس
                  </Link>
                </div>
              </>
            )}
          </section>
        ))}

        {past.length > 0 ? (
          <section className="rounded-card border border-line bg-surface-muted p-5">
            <h2 className="text-sm font-bold text-ink">امتحانات فاتت</h2>
            <ul className="mt-2 space-y-1">
              {past.map((plan) => (
                <li key={`${subjectLabel(plan.subject)}-${plan.examOn}`} className="flex items-center justify-between gap-2 text-xs text-ink-muted">
                  <span>
                    {subjectLabel(plan.subject)} · {formatDateAr(plan.examOn)}
                  </span>
                  <span>خلص</span>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
      </div>
    </main>
  );
}
