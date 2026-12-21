import Link from "next/link";
import { getContestContext } from "@/lib/contest/auth";
import { participantStats, leaderboardFor, prizeProgress } from "@/lib/contest/stats";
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
      <section className="rounded-3xl border border-slate-200 bg-white p-8 text-center shadow-sm">
        <h1 className="text-2xl font-extrabold">مسابقة نظملي</h1>
        <p className="mt-3 text-sm leading-7 text-slate-600">
          سجّل دخول بحسابك على نظملي عشان تشارك. نفس الحساب اللي بتذاكر بيه.
        </p>
        <Link
          href="/contest/login"
          className="mt-6 inline-flex rounded-xl bg-sky-600 px-5 py-3 text-sm font-bold text-white"
        >
          تسجيل الدخول
        </Link>
      </section>
    );
  }

  if (!context.contest) {
    return (
      <section className="rounded-3xl border border-slate-200 bg-white p-8 text-center shadow-sm">
        <h1 className="text-2xl font-extrabold">مفيش مسابقة مفتوحة دلوقتي</h1>
        <p className="mt-3 text-sm leading-7 text-slate-600">
          أول ما تفتح مسابقة جديدة هتلاقيها هنا. سجّل بياناتك من الآن عشان تكون جاهز.
        </p>
        <Link
          href="/contest/register"
          className="mt-6 inline-flex rounded-xl bg-sky-600 px-5 py-3 text-sm font-bold text-white"
        >
          سجّل بياناتي
        </Link>
      </section>
    );
  }

  const { contest, participant } = context;
  const [stats, prize] = participant
    ? await Promise.all([participantStats(contest.id, participant.id), prizeProgress(contest.id)])
    : [null, null];
  const top = await leaderboardFor(contest.id, { limit: 3 });

  return (
    <div className="space-y-6">
      <section className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
        <div className="bg-gradient-to-l from-sky-50 via-white to-white p-6 sm:p-8">
          <span className="inline-flex rounded-full bg-sky-100 px-3 py-1 text-xs font-bold text-sky-800">
            {contest.status === "active" ? "المسابقة شغالة" : "المسابقة قربت تقفل"}
          </span>
          <h1 className="mt-4 text-2xl font-extrabold leading-tight sm:text-3xl">{contest.title}</h1>
          {contest.description ? (
            <p className="mt-3 max-w-2xl text-sm leading-7 text-slate-600">{contest.description}</p>
          ) : null}
          <div className="mt-5 flex flex-wrap gap-x-6 gap-y-2 text-sm text-slate-600">
            <span>تبدأ: {formatDate(contest.starts_at)}</span>
            <span>تقفل: {formatDate(contest.ends_at)}</span>
            <span>سقف الملف: {contest.points_per_file_max} نقطة</span>
          </div>
          <div className="mt-6 flex flex-wrap gap-3">
            {participant ? (
              <>
                <Link href="/contest/upload" className="rounded-xl bg-sky-600 px-5 py-3 text-sm font-bold text-white">
                  ارفع ملف
                </Link>
                <Link
                  href="/contest/my-submissions"
                  className="rounded-xl border border-slate-300 px-5 py-3 text-sm font-bold text-slate-700"
                >
                  ملفاتي
                </Link>
              </>
            ) : (
              <Link href="/contest/register" className="rounded-xl bg-sky-600 px-5 py-3 text-sm font-bold text-white">
                شارك في المسابقة
              </Link>
            )}
          </div>
        </div>
      </section>

      {stats ? (
        <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[
            { label: "نقاطي", value: stats.points },
            { label: "مرتبتي", value: stats.rank ?? "—" },
            { label: "ملفات مقبولة", value: stats.approved },
            { label: "مستنية مراجعة", value: stats.pending },
          ].map((card) => (
            <div key={card.label} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <p className="text-xs font-semibold text-slate-500">{card.label}</p>
              <p className="mt-1 text-2xl font-extrabold text-sky-700">{card.value}</p>
            </div>
          ))}
        </section>
      ) : null}

      {prize ? (
        <section className="rounded-3xl border border-sky-200 bg-sky-50/70 p-6 shadow-sm">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="text-lg font-extrabold text-sky-900">طريقك للجايزة</h2>
              <p className="mt-1 text-sm text-sky-900/80">
                الجايزة على أسئلة جديدة مش موجودة عندنا، مش على عدد الملفات.
              </p>
            </div>
            <p className="text-2xl font-extrabold text-sky-800">
              {prize.newQuestions} <span className="text-sm font-bold">من {prize.threshold}</span>
            </p>
          </div>
          <div className="mt-4 h-2.5 w-full overflow-hidden rounded-full bg-white">
            <div
              className="h-full rounded-full bg-sky-600 transition-all"
              style={{
                width: `${Math.min(100, Math.round((prize.newQuestions / Math.max(1, prize.threshold)) * 100))}%`,
              }}
            />
          </div>
          {prize.eligible ? (
            <p className="mt-3 rounded-xl bg-emerald-100 px-3 py-2 text-sm font-bold text-emerald-900">
              وصلت للحد. الجايزة بتتأكد من فريق المسابقة قبل الصرف.
            </p>
          ) : (
            <p className="mt-3 text-xs text-sky-900/70">
              فاضل {Math.max(0, prize.threshold - prize.newQuestions)} سؤالًا جديدًا. السؤال الموجود عندنا أو المرفوع
              قبل كده في المسابقة ما بيتحسبش.
            </p>
          )}
        </section>
      ) : null}

      <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
        <h2 className="text-lg font-extrabold">إزاي تشارك</h2>
        <ol className="mt-4 grid gap-4 sm:grid-cols-2">
          {STEPS.map((step, index) => (
            <li key={step.title} className="flex gap-3">
              <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-sky-100 text-sm font-extrabold text-sky-700">
                {index + 1}
              </span>
              <div>
                <p className="text-sm font-bold">{step.title}</p>
                <p className="mt-1 text-sm leading-6 text-slate-600">{step.detail}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>

      <section className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
          <h2 className="text-lg font-extrabold">النقاط على إيه</h2>
          <ul className="mt-4 space-y-3 text-sm leading-6 text-slate-600">
            <li>محتوى جديد مش مكرر: النقاط الكاملة.</li>
            <li>جودة الملف ووضوحه واكتماله: نقاط على ما اتقاس فعلًا، مش على عدد الملفات.</li>
            <li>تصنيف صحيح للمادة والفصل والدرس: نقاط لما يكون التصنيف واثق.</li>
            <li>الرفع لوحده ما بيديش نقاط. النقاط بعد الفحص والموافقة.</li>
          </ul>
          <Link href="/contest/rules" className="mt-4 inline-flex text-sm font-bold text-sky-700">
            القواعد كاملة
          </Link>
        </div>

        <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
          <h2 className="text-lg font-extrabold">المتصدرون</h2>
          {top.length === 0 ? (
            <p className="mt-4 text-sm leading-6 text-slate-600">
              مفيش نقاط معتمدة لسه. أول ملف مقبول بيفتح الترتيب.
            </p>
          ) : (
            <ol className="mt-4 space-y-3">
              {top.map((row) => (
                <li key={`${row.position}-${row.display_name}`} className="flex items-center gap-3 text-sm">
                  <span className="flex h-7 w-7 items-center justify-center rounded-full bg-slate-100 font-extrabold text-slate-700">
                    {row.position}
                  </span>
                  <span className="font-bold">{row.display_name}</span>
                  {row.center_name ? <span className="text-xs text-slate-500">{row.center_name}</span> : null}
                  <span className="ms-auto font-extrabold text-sky-700">{row.points}</span>
                </li>
              ))}
            </ol>
          )}
          <Link href="/contest/leaderboard" className="mt-4 inline-flex text-sm font-bold text-sky-700">
            الترتيب الكامل
          </Link>
        </div>
      </section>

      <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
        <h2 className="text-lg font-extrabold">ملكية ملفاتك</h2>
        <p className="mt-2 text-sm leading-7 text-slate-600">
          رفعك لملف مش معناه إن المنصة بقت مالكة له. كل نوع استخدام موافقة منفصلة، وتقدر تسحبها في أي وقت.
        </p>
        <ul className="mt-4 grid gap-2 text-sm text-slate-600 sm:grid-cols-2">
          {CONTEST_CONSENTS.map((consent) => (
            <li key={consent.type} className="rounded-xl bg-slate-50 px-3 py-2">
              <span className="font-bold">{consent.label}</span>
              <span className="text-xs text-slate-500"> · {consent.required ? "مطلوبة للمشاركة" : "اختيارية"}</span>
            </li>
          ))}
        </ul>
        <Link href="/contest/privacy" className="mt-4 inline-flex text-sm font-bold text-sky-700">
          الخصوصية وحقوقك
        </Link>
      </section>
    </div>
  );
}
