import Link from "next/link";
import { ArrowLeft, PlayCircle, Target, Trophy } from "lucide-react";
import { createAdminClient } from "@/lib/supabase/server";
import { requireStudent } from "@/lib/student-auth";
import StudentSignOut from "@/components/student/StudentSignOut";
import StudentSections from "@/components/student/StudentSections";
import { trialSentence, trialState } from "@/lib/student-trial";
import { formatDateTimeAr, formatPercentAr, toArabicDigits } from "@/lib/utils";
import BrandMark from "@/components/BrandMark";
import { subjectLabel } from "@/lib/utils";
import StudentBell from "@/components/student/StudentBell";
import TelegramCta from "@/components/TelegramCta";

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

  const { data: sessions } = await admin
    .from("quiz_sessions")
    .select("id, subject, topic, status, score, num_questions, created_at")
    .eq("user_id", student.userId)
    .order("created_at", { ascending: false })
    .limit(50);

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

  const firstName = student.fullName.split(" ")[0];
  const trial = trialState(student.createdAt);

  return (
    <main className="mx-auto w-full max-w-4xl px-4 py-6 sm:px-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="flex h-11 w-11 items-center justify-center rounded-control bg-sky-600 text-white shadow-accent">
            <BrandMark className="h-[22px] w-[22px]" />
          </span>
          <div>
            <h1 className="text-xl font-extrabold tracking-tight text-ink">أهلًا يا {firstName}</h1>
            <p className="text-caption text-ink-muted">جاهز لكويز جديد اليوم؟</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <StudentBell userId={student.userId} />
          <StudentSignOut />
        </div>
      </header>

      <div
        className={`mt-4 flex flex-col gap-2 rounded-card border px-4 py-3.5 text-sm sm:flex-row sm:items-center sm:justify-between ${
          trial.expired
            ? "border-warning-100 bg-warning-50 text-warning-700"
            : "border-sky-200 bg-sky-50 text-ink"
        }`}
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

      <StudentSections className="mt-5" />

      <section className="mt-4 grid grid-cols-3 gap-2 sm:gap-3" aria-label="إحصائياتك">
        <article className="card p-3.5 sm:p-4">
          <div className="flex items-center justify-between">
            <p className="stat-label">كويزات</p>
            <Target size={17} className="text-ink-muted" aria-hidden="true" />
          </div>
          <p className="stat-value mt-2 text-2xl sm:text-3xl">
            {finished.length > 0 ? toArabicDigits(finished.length) : "—"}
          </p>
        </article>
        <article className="card p-3.5 sm:p-4">
          <div className="flex items-center justify-between">
            <p className="stat-label">المتوسط</p>
            <Trophy size={17} className="text-ink-muted" aria-hidden="true" />
          </div>
          <p className="stat-value mt-2 text-2xl sm:text-3xl">{formatPercentAr(avg)}</p>
        </article>
        <article className="card p-3.5 sm:p-4">
          <div className="flex items-center justify-between">
            <p className="stat-label">الأفضل</p>
            <Trophy size={17} className="text-ink-muted" aria-hidden="true" />
          </div>
          <p className="stat-value mt-2 text-2xl sm:text-3xl">{formatPercentAr(best)}</p>
        </article>
      </section>

      <section className="panel mt-4 flex flex-wrap items-center justify-between gap-4 p-5">
        <div className="min-w-0">
          <h2 className="text-lg font-bold text-ink">ابدأ كويز جديد</h2>
          <p className="mt-1 text-body text-ink-soft">
            اختار المادة والموضوع والوقت، ونجهّز الأسئلة على طول.
          </p>
        </div>
        <Link href="/student/quiz/new" className="btn-student px-6 py-3">
          <PlayCircle size={18} aria-hidden="true" />
          ابدأ الآن
        </Link>
      </section>

      <div className="mt-4">
        <TelegramCta variant="strip" />
      </div>

      <section className="card mt-6 overflow-hidden" aria-label="آخر الكويزات">
        <div className="flex items-center justify-between border-b border-line px-5 py-4">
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
                    className="flex flex-wrap items-center justify-between gap-2 px-5 py-3.5 transition-colors duration-200 ease-smooth hover:bg-surface-muted"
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
          <div className="px-5 py-12 text-center">
            <p className="text-2xl" aria-hidden="true">
              🌱
            </p>
            <p className="mt-2 text-sm font-semibold text-ink">لسه مفيش كويزات</p>
            <p className="mt-1 text-caption text-ink-muted">ابدأ أول كويز، وأول ما تغلط في سؤال هيرجع لك هنا.</p>
          </div>
        )}
      </section>
    </main>
  );
}
