import { publicMetadata } from "@/lib/seo";
import Link from "next/link";
import { getContestContext } from "@/lib/contest/auth";
import { leaderboardFor, participantStats } from "@/lib/contest/stats";

export const dynamic = "force-dynamic";
export const metadata = publicMetadata({
  title: "المتصدرون",
  description: "متصدرو مسابقة نظملي بالنقاط وعدد الملفات المقبولة بعد المراجعة.",
  path: "/contest/leaderboard",
  ogTitle: "المتصدرون | مسابقة نظملي",
});

export default async function LeaderboardPage() {
  const context = await getContestContext();

  if (!context?.contest) {
    return (
      <section className="empty-state">
        <h1 className="text-xl font-extrabold">مفيش مسابقة مفتوحة دلوقتي</h1>
        <p className="mt-2 text-sm text-ink-soft">الترتيب بيظهر لما تفتح مسابقة وتتعتمد نقاط.</p>
        <div className="flex flex-wrap justify-center gap-3">
          <Link href="/contest/rules" className="btn-primary">اقرأ القواعد</Link>
          <Link href="/contest" className="link-quiet min-h-11">رجوع للمسابقة</Link>
        </div>
      </section>
    );
  }

  const contest = context.contest;
  const [top, mine] = await Promise.all([
    leaderboardFor(contest.id, { limit: 10 }),
    context.participant ? participantStats(contest.id, context.participant.id) : Promise.resolve(null),
  ]);

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="title">المتصدرون</h1>
          <p className="mt-2 text-sm text-ink-soft">
            الترتيب بالنقاط المعتمدة فقط. عند التعادل: عدد الملفات المقبولة، ثم أقدم اعتماد.
          </p>
        </div>
        {mine ? (
          <div className="alert-info">
            <span className="font-bold text-navy dark:text-blue-100">مرتبتك: {mine.rank ?? "—"}</span>
            <span className="mx-2 text-blue-300">|</span>
            <span className="font-bold text-navy dark:text-blue-100">{mine.points} نقطة</span>
          </div>
        ) : null}
      </header>

      {top.length === 0 ? (
        <p className="empty-state text-sm">
          مفيش نقاط معتمدة لسه. أول ملف مقبول بيفتح الترتيب.
        </p>
      ) : (
        <div className="table-wrap">
          <table className="table-clean">
            <thead>
              <tr>
                <th className="font-semibold">#</th>
                <th className="font-semibold">الاسم</th>
                <th className="font-semibold">السنتر</th>
                <th className="font-semibold">ملفات مقبولة</th>
                <th className="font-semibold">النقاط</th>
              </tr>
            </thead>
            <tbody>
              {top.map((row) => (
                <tr key={`${row.position}-${row.display_name}`}>
                  <td className="font-extrabold text-ink-muted">{row.position}</td>
                  <td className="font-bold">{row.display_name}</td>
                  <td className="text-ink-soft">{row.center_name ?? "—"}</td>
                  <td className="text-ink-soft">{row.approved_uploads}</td>
                  <td className="font-extrabold text-brand-deep dark:text-blue-300">{row.points}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <p className="text-xs leading-6 text-ink-muted">
        ما بنعرضش أرقام هواتف ولا بريد ولا ملفات. الاسم المعروض هو اللي اخترته وقت التسجيل.
      </p>
    </div>
  );
}
