import Link from "next/link";
import { getContestContext } from "@/lib/contest/auth";
import { participantStats, leaderboardFor } from "@/lib/contest/stats";
import { CONTEST_CONSENTS } from "@/lib/contest/config";

export const dynamic = "force-dynamic";

const STEPS = [
  { title: "سجّل بياناتك", detail: "بنفس حسابك على نظملي. مفيش حساب تاني، ومفيش تسجيل مكرر." },
  { title: "أكّد رقم واتسابك", detail: "كود بيتبعت على رقمك، وصالح عشر دقايق." },
  { title: "ارفع ملفاتك", detail: "PDF أو صور: مذكرة، ملخص، بنك أسئلة، أو ملف مراجعة." },
  { title: "نراجع ونحسب", detail: "بنفحص التكرار والجودة والتصنيف، وبعد الموافقة بس بتاخد نقاطك." },
];

function formatDate(value: string | null): string {
  if (!value) return "مفتوحة";
  try {
    return new Intl.DateTimeFormat("ar-EG", { dateStyle: "medium" }).format(new Date(value));
  } catch {
    return "—";
  }
}

export default async function ContestLandingPage() {
  const context = await getContestContext();

  if (!context) {
    return (
      <section className="empty-state">
        <h1 className="title">مسابقة نظملي</h1>
        <p className="mt-3 text-sm leading-7 text-ink-soft">
          سجّل دخول بحسابك على نظملي عشان تشارك. نفس الحساب اللي بتذاكر بيه.
        </p>
        <Link
          href="/contest/login"
          className="btn-primary"
        >
          تسجيل الدخول
        </Link>
      </section>
    );
  }

  if (!context.contest) {
    return (
      <section className="empty-state">
        <h1 className="title">مفيش مسابقة مفتوحة دلوقتي</h1>
        <p className="mt-3 text-sm leading-7 text-ink-soft">
          أول ما تفتح مسابقة جديدة هتلاقيها هنا. لحد وقتها اقرأ القواعد وجهّز ملفاتك، ومفيش تسجيل أو رفع متاح دلوقتي.
        </p>
        <div className="flex flex-wrap justify-center gap-3">
          <Link href="/contest/rules" className="btn-primary">
            اقرأ القواعد
          </Link>
          <Link href="/student/today" className="btn-secondary">
            ارجع للوحة الطالب
          </Link>
        </div>
      </section>
    );
  }

  const { contest, participant } = context;
  const stats = participant ? await participantStats(contest.id, participant.id) : null;
  const top = await leaderboardFor(contest.id, { limit: 3 });

  return (
    <div className="space-y-6">
      <section className="border-b border-line pb-8">
        <div>
          <span className="badge border-blue-200 bg-brand-soft text-brand-deep dark:border-blue-900 dark:bg-blue-950 dark:text-blue-200">
            {contest.status === "active" ? "المسابقة شغالة" : "المسابقة قربت تقفل"}
          </span>
          <h1 className="display mt-4 text-ink">{contest.title}</h1>
          {contest.description ? (
            <p className="lead mt-3 max-w-2xl">{contest.description}</p>
          ) : null}
          <div className="mt-4 flex flex-wrap gap-x-6 gap-y-2 text-sm text-ink-soft">
            <span>تبدأ: {formatDate(contest.starts_at)}</span>
            <span>تقفل: {formatDate(contest.ends_at)}</span>
            <span>سقف الملف: {contest.points_per_file_max} نقطة</span>
          </div>
          <div className="mt-6 flex flex-wrap gap-3">
            {participant ? (
              <>
                <Link href="/contest/upload" className="btn-primary">
                  ارفع ملف
                </Link>
                <Link
                  href="/contest/my-submissions"
                  className="btn-secondary"
                >
                  ملفاتي
                </Link>
              </>
            ) : (
              <Link href="/contest/register" className="btn-primary">
                شارك في المسابقة
              </Link>
            )}
          </div>
        </div>
      </section>

      {stats ? (
        <section className="grid grid-cols-2 gap-px overflow-hidden rounded-card border border-line bg-line sm:grid-cols-4">
          {[
            { label: "نقاطي", value: stats.points },
            { label: "مرتبتي", value: stats.rank ?? "—" },
            { label: "ملفات مقبولة", value: stats.approved },
            { label: "مستنية مراجعة", value: stats.pending },
          ].map((card) => (
            <div key={card.label} className="bg-surface p-4">
              <p className="text-xs font-semibold text-ink-muted">{card.label}</p>
              <p className="stat-value mt-2">{card.value}</p>
            </div>
          ))}
        </section>
      ) : null}

      <section className="border-t border-line pt-6">
        <h2 className="text-lg font-extrabold text-ink">إزاي تشارك</h2>
        <ol className="mt-4 grid gap-4 sm:grid-cols-2">
          {STEPS.map((step, index) => (
            <li key={step.title} className="flex gap-3">
              <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-blue-100 dark:bg-blue-900 text-sm font-extrabold text-brand-deep dark:text-blue-300">
                {index + 1}
              </span>
              <div>
                <p className="text-sm font-bold">{step.title}</p>
                <p className="mt-1 text-sm leading-6 text-ink-soft">{step.detail}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>

      <section className="grid gap-6 lg:grid-cols-2">
        <div className="border-t border-line pt-6">
          <h2 className="text-lg font-extrabold">النقاط على إيه</h2>
          <ul className="mt-4 space-y-3 text-sm leading-6 text-ink-soft">
            <li>محتوى جديد مش مكرر: النقاط الكاملة.</li>
            <li>جودة الملف ووضوحه واكتماله: نقاط على ما اتقاس فعلًا، مش على عدد الملفات.</li>
            <li>تصنيف صحيح للمادة والفصل والدرس: نقاط لما يكون التصنيف واثق.</li>
            <li>الرفع لوحده ما بيديش نقاط. النقاط بعد الفحص والموافقة.</li>
          </ul>
          <Link href="/contest/rules" className="link-quiet mt-2 min-h-11">
            القواعد كاملة
          </Link>
        </div>

        <div className="border-t border-line pt-6">
          <h2 className="text-lg font-extrabold">المتصدرون</h2>
          {top.length === 0 ? (
            <p className="mt-4 text-sm leading-6 text-ink-soft">
              مفيش نقاط معتمدة لسه. أول ملف مقبول بيفتح الترتيب.
            </p>
          ) : (
            <ol className="mt-4 space-y-3">
              {top.map((row) => (
                <li key={`${row.position}-${row.display_name}`} className="flex items-center gap-3 text-sm">
                  <span className="flex h-7 w-7 items-center justify-center rounded-full bg-surface-muted font-extrabold text-ink-soft">
                    {row.position}
                  </span>
                  <span className="font-bold">{row.display_name}</span>
                  {row.center_name ? <span className="text-xs text-ink-muted">{row.center_name}</span> : null}
                  <span className="ms-auto font-extrabold text-brand-deep dark:text-blue-300">{row.points}</span>
                </li>
              ))}
            </ol>
          )}
          <Link href="/contest/leaderboard" className="link-quiet mt-2 min-h-11">
            الترتيب الكامل
          </Link>
        </div>
      </section>

      <section className="border-t border-line pt-6">
        <h2 className="text-lg font-extrabold text-ink">ملكية ملفاتك</h2>
        <p className="mt-2 text-sm leading-7 text-ink-soft">
          رفعك لملف مش معناه إن المنصة بقت مالكة له. كل نوع استخدام موافقة منفصلة، وتقدر تسحبها في أي وقت.
        </p>
        <ul className="mt-4 grid gap-2 text-sm text-ink-soft sm:grid-cols-2">
          {CONTEST_CONSENTS.map((consent) => (
            <li key={consent.type} className="border-b border-line px-1 py-2">
              <span className="font-bold">{consent.label}</span>
              <span className="text-xs text-ink-muted"> · {consent.required ? "مطلوبة للمشاركة" : "اختيارية"}</span>
            </li>
          ))}
        </ul>
        <Link href="/contest/privacy" className="link-quiet mt-2 min-h-11">
          الخصوصية وحقوقك
        </Link>
      </section>
    </div>
  );
}
