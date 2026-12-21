import Link from "next/link";
import { getContestContext } from "@/lib/contest/auth";
import { leaderboardFor, participantStats } from "@/lib/contest/stats";

export const dynamic = "force-dynamic";
export const metadata = { title: "المتصدرون" };

export default async function LeaderboardPage() {
  const context = await getContestContext();

  if (!context?.contest) {
    return (
      <section className="rounded-3xl border border-slate-200 bg-white p-8 text-center shadow-sm">
        <h1 className="text-xl font-extrabold">مفيش مسابقة مفتوحة دلوقتي</h1>
        <Link href="/contest" className="mt-4 inline-flex text-sm font-bold text-sky-700">
          رجوع للمسابقة
        </Link>
      </section>
    );
  }

  const contest = context.contest;
  const [top, mine] = await Promise.all([
    leaderboardFor(contest.id, { limit: 10 }),
    context.participant ? participantStats(contest.id, context.participant.id) : Promise.resolve(null),
  ]);

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold">المتصدرون</h1>
          <p className="mt-2 text-sm text-slate-600">
            الترتيب بالنقاط المعتمدة فقط. عند التعادل: عدد الملفات المقبولة، ثم أقدم اعتماد.
          </p>
        </div>
        {mine ? (
          <div className="rounded-2xl border border-sky-200 bg-sky-50 px-4 py-3 text-sm">
            <span className="font-bold text-sky-900">مرتبتك: {mine.rank ?? "—"}</span>
            <span className="mx-2 text-sky-300">|</span>
            <span className="font-bold text-sky-900">{mine.points} نقطة</span>
          </div>
        ) : null}
      </header>

      {top.length === 0 ? (
        <p className="rounded-3xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-600 shadow-sm">
          مفيش نقاط معتمدة لسه. أول ملف مقبول بيفتح الترتيب.
        </p>
      ) : (
        <div className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
          <table className="w-full text-right text-sm">
            <thead className="bg-slate-50 text-xs text-slate-500">
              <tr>
                <th className="px-4 py-3 font-semibold">#</th>
                <th className="px-4 py-3 font-semibold">الاسم</th>
                <th className="px-4 py-3 font-semibold">السنتر</th>
                <th className="px-4 py-3 font-semibold">ملفات مقبولة</th>
                <th className="px-4 py-3 font-semibold">النقاط</th>
              </tr>
            </thead>
            <tbody>
              {top.map((row) => (
                <tr key={`${row.position}-${row.display_name}`} className="border-t border-slate-100">
                  <td className="px-4 py-3 font-extrabold text-slate-500">{row.position}</td>
                  <td className="px-4 py-3 font-bold">{row.display_name}</td>
                  <td className="px-4 py-3 text-slate-600">{row.center_name ?? "—"}</td>
                  <td className="px-4 py-3 text-slate-600">{row.approved_uploads}</td>
                  <td className="px-4 py-3 font-extrabold text-sky-700">{row.points}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <p className="text-xs leading-6 text-slate-500">
        ما بنعرضش أرقام هواتف ولا بريد ولا ملفات. الاسم المعروض هو اللي اخترته وقت التسجيل.
      </p>
    </div>
  );
}
