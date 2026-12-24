import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { createAdminClient } from "@/lib/supabase/server";
import { requireStudent } from "@/lib/student-auth";
import StudentSignOut from "@/components/student/StudentSignOut";
import StudentSections from "@/components/student/StudentSections";
import { trialSentence, trialState } from "@/lib/student-trial";
import { getPlatformSettings } from "@/lib/platform-settings";
import { formatDateTimeAr, formatPercentAr, toArabicDigits } from "@/lib/utils";
import BrandMark from "@/components/BrandMark";
import { subjectLabel } from "@/lib/utils";
import StudentBell from "@/components/student/StudentBell";
import LearningPath from "@/components/student/LearningPath";

export const dynamic = "force-dynamic";

const STATUS_LABELS: Record<string, { label: string; className: string }> = {
  generating: { label: "بيتجهز", className: "badge-warning" },
  ready: { label: "جاهز", className: "badge-sky" },
  in_progress: { label: "بتحل", className: "badge-sky" },
  submitted: { label: "اتسلّم", className: "badge-success" },
  expired: { label: "الوقت خلص", className: "badge-danger" },
  failed: { label: "ما نفعش", className: "badge-danger" },
};

export default async function StudentHomePage() {
  const student = await requireStudent();
  const admin = createAdminClient();

  const [{ data: sessions }, { data: roster }] = await Promise.all([
    admin
      .from("quiz_sessions")
      .select("id, subject, topic, status, score, num_questions, created_at")
      .eq("user_id", student.userId)
      .order("created_at", { ascending: false })
      .limit(50)
      .abortSignal(AbortSignal.timeout(5000)),
    admin
      .from("students")
      .select("group_id")
      .eq("portal_user_id", student.userId)
      .abortSignal(AbortSignal.timeout(5000))
      .maybeSingle<{ group_id: string | null }>(),
  ]);

  const list = sessions ?? [];
  const finished = list.filter(
    (s) => s.status === "submitted" && typeof s.score === "number"
  );
  const avg =
    finished.length > 0
      ? Math.round(
          (finished.reduce(
            (sum, s) => sum + ((s.score as number) / s.num_questions) * 100,
            0
          ) /
            finished.length) *
            10
        ) / 10
      : null;
  const best =
    finished.length > 0
      ? Math.max(
          ...finished.map((s) =>
            Math.round(((s.score as number) / s.num_questions) * 100)
          )
        )
      : null;

  const displayName = student.fullName.trim();
  const settings = await getPlatformSettings();
  const trial = trialState(student.createdAt, new Date(), settings.trialDays);

  // اختبارات المدرس لمجموعة الطالب: الأسئلة على الشاشة، والتصحيح مطابقة.
  let openAssessments: {
    id: string;
    title: string;
    deadline: string | null;
    answer_mode: string | null;
    questionCount: number;
    attempt: { score: number; max_score: number; status: string } | null;
  }[] = [];

  if (roster?.group_id) {
    const { data: asmts } = await admin
      .from("assessments")
      .select("id, title, deadline, answer_mode")
      .eq("group_id", roster.group_id)
      .is("archived_at", null)
      .order("created_at", { ascending: false })
      .limit(20)
      .abortSignal(AbortSignal.timeout(5000));

    const ids = (asmts ?? []).map((item) => item.id);
    if (ids.length > 0) {
      const [{ data: questionRows }, { data: attemptRows }] = await Promise.all([
        admin.from("assessment_questions").select("assessment_id").in("assessment_id", ids).abortSignal(AbortSignal.timeout(5000)),
        admin
          .from("assessment_attempts")
          .select("assessment_id, score, max_score, status")
          .eq("student_id", student.userId)
          .in("assessment_id", ids)
          .abortSignal(AbortSignal.timeout(5000)),
      ]);
      const counts = new Map<string, number>();
      for (const question of questionRows ?? []) {
        const key = question.assessment_id as string;
        counts.set(key, (counts.get(key) ?? 0) + 1);
      }
      const attempts = new Map<
        string,
        { score: number; max_score: number; status: string }
      >();
      for (const attempt of attemptRows ?? []) {
        attempts.set(attempt.assessment_id as string, {
          score: Number(attempt.score),
          max_score: Number(attempt.max_score),
          status: attempt.status as string,
        });
      }
      openAssessments = (asmts ?? [])
        .map((item) => ({
          id: item.id,
          title: item.title as string,
          deadline: (item.deadline as string | null) ?? null,
          answer_mode: (item.answer_mode as string | null) ?? null,
          questionCount: counts.get(item.id) ?? 0,
          attempt: attempts.get(item.id) ?? null,
        }))
        .filter((item) => item.questionCount > 0);
    }
  }

  return (
    <main className="mx-auto w-full max-w-4xl px-4 py-6 sm:px-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="flex h-11 w-11 items-center justify-center rounded-control bg-sky-600 text-white">
            <BrandMark className="h-[22px] w-[22px]" />
          </span>
          <div>
            <h1 className="text-xl font-extrabold tracking-tight text-ink">أهلًا يا {displayName}</h1>
            <p className="text-caption text-ink-muted">جاهز لكويز جديد اليوم؟</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Link href="/student/profile" className="btn-secondary min-h-11 px-3 text-sm">
            ملفي الدراسي
          </Link>
          <StudentBell userId={student.userId} />
          <StudentSignOut />
        </div>
      </header>

      {!student.gradeId ? (
        <div className="alert-warning mt-4 flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <p className="font-bold">
            لسه ما كمّلتش بيانات صفك، فموادك مش هتظهر كلها. كمّل التأهيل مرة واحدة وكل
            مواد صفك هتفتح تلقائيًا.
          </p>
          <Link href="/student/onboarding" className="btn-primary shrink-0 px-5">
            كمّل بياناتي
          </Link>
        </div>
      ) : null}

      <div
        className={`${trial.expired ? "alert-warning" : "alert-info"} mt-4 flex-col gap-2 sm:flex-row sm:items-center sm:justify-between`}
      >
        <div className="min-w-0">
          <p className="font-bold">{trialSentence(trial)}</p>
          <p className="mt-1 text-caption leading-6 text-ink-soft">
            {trial.expired
              ? "حسابك شغال، وكل حاجة اتحفظت. عشان تبدأ كويزات جديدة، اشترك من صفحة المدفوعات، والمنصة بتفعّل حسابك على واتساب."
              : "تجربتك بلا دفع ولا بطاقة. لو حبيت تكمل بعدها، اشتراكك بيتفعّل من المنصة على واتساب."}
          </p>
        </div>
        <Link href="/student/payments" className="link-quiet shrink-0">
          صفحة المدفوعات
          <ArrowLeft size={15} aria-hidden="true" />
        </Link>
      </div>

      <LearningPath finishedQuizzes={finished.length} />

      <StudentSections className="mt-5" />

      <section className="card mt-4 grid grid-cols-3" aria-label="إحصائياتك">
        <div className="px-3 py-4 text-center sm:px-4">
          <p className="stat-label">كويزات منتهية</p>
          <p className="stat-value mt-1.5 text-2xl sm:text-3xl">
            {finished.length > 0 ? toArabicDigits(finished.length) : "—"}
          </p>
        </div>
        <div className="border-s border-line px-3 py-4 text-center sm:px-4">
          <p className="stat-label">المتوسط</p>
          <p className="stat-value mt-1.5 text-2xl sm:text-3xl">{formatPercentAr(avg)}</p>
        </div>
        <div className="border-s border-line px-3 py-4 text-center sm:px-4">
          <p className="stat-label">الأفضل</p>
          <p className="stat-value mt-1.5 text-2xl sm:text-3xl">{formatPercentAr(best)}</p>
        </div>
      </section>

      <section className="mt-6 flex flex-wrap items-center justify-between gap-4 border-y border-line py-5">
        <div className="min-w-0">
          <h2 className="text-lg font-bold text-ink">ابدأ كويز جديد</h2>
          <p className="mt-1 text-body text-ink-soft">
            اختار المادة والموضوع والوقت، ونجهّز الأسئلة على طول.
          </p>
        </div>
        <Link href="/student/quiz/new" className="btn-primary px-6">
          ابدأ الآن
        </Link>
      </section>

      {openAssessments.length > 0 ? (
        <section className="card mt-4 overflow-hidden" aria-label="اختبارات من مدرسك">
          <div className="flex items-center justify-between border-b border-line px-4 py-3.5 sm:px-5">
            <h2 className="text-base font-bold text-ink">اختبارات من مدرسك</h2>
            <span className="text-caption text-ink-muted">
              {toArabicDigits(openAssessments.length)} اختبار
            </span>
          </div>
          <ul className="divide-y divide-line">
            {openAssessments.map((item) => (
              <li key={item.id}>
                <Link
                  href={`/student/assessments/${item.id}`}
                  className="flex min-h-14 flex-wrap items-center justify-between gap-2 px-4 py-3 transition-colors hover:bg-surface-muted sm:px-5"
                >
                  <div className="min-w-0">
                    <p className="font-semibold text-ink">{item.title}</p>
                    <p className="text-xs text-ink-muted">
                      {toArabicDigits(item.questionCount)} سؤال
                      {item.answer_mode === "mcq_essay" ? " · مع تعليل" : ""}
                      {item.deadline
                        ? ` · آخر ميعاد ${formatDateTimeAr(item.deadline)}`
                        : ""}
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    {item.attempt ? (
                      <span className="text-sm font-bold text-ink">
                        {toArabicDigits(item.attempt.score)} / {toArabicDigits(item.attempt.max_score)}
                      </span>
                    ) : null}
                    <span className={item.attempt ? "badge-success" : "badge-sky"}>
                      {item.attempt
                        ? item.attempt.status === "approved"
                          ? "معتمد"
                          : "اتسلّم"
                        : "لسه ماحلّوش"}
                    </span>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section className="card mt-6 overflow-hidden" aria-label="آخر الكويزات">
        <div className="flex items-center justify-between border-b border-line px-4 py-3.5 sm:px-5">
          <h2 className="text-base font-bold text-ink">آخر كويزاتك</h2>
          <span className="text-caption text-ink-muted">
            {finished.length > 0 ? `${toArabicDigits(finished.length)} منتهية` : "لسه فاضية"}
          </span>
        </div>
        {list.length > 0 ? (
          <ul className="divide-y divide-line">
            {list.slice(0, 5).map((s) => {
              const badge = STATUS_LABELS[s.status] ?? STATUS_LABELS.failed!;
              const href =
                s.status === "submitted"
                  ? `/student/quiz/${s.id}/result`
                  : `/student/quiz/${s.id}`;
              return (
                <li key={s.id}>
                  <Link
                    href={href}
                    className="flex min-h-14 flex-wrap items-center justify-between gap-2 px-4 py-3 transition-colors hover:bg-surface-muted sm:px-5"
                  >
                    <div className="min-w-0">
                      <p className="font-semibold text-ink">
                        {subjectLabel(s.subject)}
                        {s.topic ? ` · ${s.topic}` : ""}
                      </p>
                      <p className="text-xs text-ink-muted">{formatDateTimeAr(s.created_at)}</p>
                    </div>
                    <div className="flex items-center gap-3">
                      {s.status === "submitted" && typeof s.score === "number" ? (
                        <span className="text-sm font-bold text-ink">
                          {toArabicDigits(s.score)} / {toArabicDigits(s.num_questions)}
                        </span>
                      ) : null}
                      <span className={badge.className}>{badge.label}</span>
                    </div>
                  </Link>
                </li>
              );
            })}
          </ul>
        ) : (
          <div className="empty-state m-4">
            <p className="text-sm font-semibold text-ink">لسه مفيش كويزات</p>
            <p className="text-sm leading-7">ابدأ أول كويز، وأول ما تغلط في سؤال هيرجع لك هنا.</p>
            <Link href="/student/quiz/new" className="btn-primary mt-2 px-5">
              ابدأ أول كويز
            </Link>
          </div>
        )}
      </section>
    </main>
  );
}
