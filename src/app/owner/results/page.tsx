import type { Metadata } from "next";
import { requireAdminScope } from "@/lib/auth";
import { ownerTimeout } from "@/lib/owner-center";
import {
  anyTable,
  avg,
  cleanParam,
  likePattern,
  pct,
  resolvePeriod,
  studentNames,
} from "@/lib/owner-ops";
import { createAdminClient } from "@/lib/supabase/server";
import { formatDateTimeAr, formatNumber, formatPercentAr } from "@/lib/utils";
import {EmptyState, Field, FilterForm, PageHead, Stat, SectionTabs } from "@/components/owner/ui";
import { ExportButton } from "@/components/owner/ops-client";

export const metadata: Metadata = { title: "النتائج" };
export const dynamic = "force-dynamic";

type Params = Record<string, string | undefined>;

interface ResultRow {
  kind: string;
  userId: string | null;
  subject: string;
  score: number | null;
  total: number | null;
  percent: number | null;
  at: string;
}

const BUCKETS = [
  { label: "أقل من 50%", min: 0, max: 49 },
  { label: "50–64%", min: 50, max: 64 },
  { label: "65–79%", min: 65, max: 79 },
  { label: "80–89%", min: 80, max: 89 },
  { label: "90–100%", min: 90, max: 100 },
] as const;

export default async function OwnerResultsPage({ searchParams }: { searchParams: Promise<Params> }) {
  await requireAdminScope("results.view");
  const params = await searchParams;
  const subject = cleanParam(params.subject);
  const kind = ["all", "quiz", "round", "attempt"].includes(params.kind ?? "") ? (params.kind as string) : "all";
  const period = resolvePeriod(params);
  const admin = createAdminClient();

  const results: ResultRow[] = [];
  let loadError = false;

  if (kind === "all" || kind === "quiz") {
    let query = admin
      .from("quiz_sessions")
      .select("user_id, subject, topic, score, num_questions, finished_at, created_at")
      .eq("status", "submitted")
      .not("score", "is", null);
    if (subject) query = query.ilike("subject", likePattern(subject));
    if (period.fromIso) query = query.gte("created_at", period.fromIso);
    if (period.toIso) query = query.lte("created_at", period.toIso);
    const { data, error } = await query.order("created_at", { ascending: false }).limit(1000).abortSignal(ownerTimeout(8000));
    if (error) loadError = true;
    for (const row of (data ?? []) as Record<string, unknown>[]) {
      results.push({
        kind: "كويز طالب",
        userId: String(row.user_id),
        subject: `${String(row.subject ?? "")}${row.topic ? ` — ${String(row.topic)}` : ""}`,
        score: typeof row.score === "number" ? row.score : null,
        total: Number(row.num_questions ?? 0) || null,
        percent: pct(typeof row.score === "number" ? row.score : null, Number(row.num_questions)),
        at: String(row.finished_at ?? row.created_at ?? ""),
      });
    }
  }

  if (kind === "all" || kind === "round") {
    let query = anyTable(admin, "exam_rounds")
      .select("user_id, subject, score, total, finished_at, created_at")
      .eq("status", "finished")
      .not("score", "is", null);
    if (subject) query = query.ilike("subject", likePattern(subject));
    if (period.fromIso) query = query.gte("created_at", period.fromIso);
    if (period.toIso) query = query.lte("created_at", period.toIso);
    const { data, error } = await query.order("created_at", { ascending: false }).limit(1000).abortSignal(ownerTimeout(8000));
    if (error) loadError = true;
    for (const row of (data ?? []) as Record<string, unknown>[]) {
      results.push({
        kind: "جولة امتحان",
        userId: String(row.user_id),
        subject: String(row.subject ?? ""),
        score: typeof row.score === "number" ? row.score : null,
        total: Number(row.total ?? 0) || null,
        percent: pct(typeof row.score === "number" ? row.score : null, Number(row.total)),
        at: String(row.finished_at ?? row.created_at ?? ""),
      });
    }
  }

  if (kind === "all" || kind === "attempt") {
    let query = anyTable(admin, "assessment_attempts").select(
      "student_id, assessment_id, score, max_score, submitted_at"
    );
    if (period.fromIso) query = query.gte("submitted_at", period.fromIso);
    if (period.toIso) query = query.lte("submitted_at", period.toIso);
    const { data, error } = await query.order("submitted_at", { ascending: false }).limit(1000).abortSignal(ownerTimeout(8000));
    if (error) loadError = true;
    const attempts = (data ?? []) as Record<string, unknown>[];
    const assessmentIds = [...new Set(attempts.map((row) => String(row.assessment_id)))].slice(0, 200);
    const titles = new Map<string, string>();
    if (assessmentIds.length > 0) {
      const { data: assessments } = await anyTable(admin, "assessments")
        .select("id, title")
        .in("id", assessmentIds)
        .abortSignal(ownerTimeout());
      for (const row of (assessments ?? []) as Record<string, unknown>[]) {
        titles.set(String(row.id), String(row.title ?? ""));
      }
    }
    for (const row of attempts) {
      results.push({
        kind: "محاولة تقييم",
        userId: String(row.student_id),
        subject: titles.get(String(row.assessment_id)) ?? "تقييم",
        score: Number(row.score ?? 0),
        total: Number(row.max_score ?? 0) || null,
        percent: pct(Number(row.score), Number(row.max_score)),
        at: String(row.submitted_at ?? ""),
      });
    }
  }

  results.sort((a, b) => (a.at < b.at ? 1 : -1));
  const percents = results.map((row) => row.percent).filter((v): v is number => v !== null);
  const mean = avg(percents);
  const passRate = percents.length ? Math.round((percents.filter((v) => v >= 50).length / percents.length) * 100) : null;
  const names = await studentNames(admin, results.slice(0, 100).map((row) => row.userId));

  // أكثر المواد/الموضوعات أخطاءً: تجميع محدود من أحدث صفوف student_mistakes.
  let mistakesQuery = admin
    .from("student_mistakes")
    .select("subject, topic, times_wrong, times_right")
    .order("times_wrong", { ascending: false })
    .limit(2000);
  if (subject) mistakesQuery = mistakesQuery.ilike("subject", likePattern(subject));
  const { data: mistakeRows, error: mistakesError } = await mistakesQuery.abortSignal(ownerTimeout(8000));
  const bySubject = new Map<string, { wrong: number; right: number; rows: number }>();
  const byTopic = new Map<string, { wrong: number; right: number }>();
  for (const row of (mistakeRows ?? []) as Record<string, unknown>[]) {
    const subjectKey = String(row.subject ?? "—");
    const entry = bySubject.get(subjectKey) ?? { wrong: 0, right: 0, rows: 0 };
    entry.wrong += Number(row.times_wrong ?? 0);
    entry.right += Number(row.times_right ?? 0);
    entry.rows += 1;
    bySubject.set(subjectKey, entry);
    if (row.topic) {
      const topicKey = `${subjectKey} — ${String(row.topic)}`;
      const topicEntry = byTopic.get(topicKey) ?? { wrong: 0, right: 0 };
      topicEntry.wrong += Number(row.times_wrong ?? 0);
      topicEntry.right += Number(row.times_right ?? 0);
      byTopic.set(topicKey, topicEntry);
    }
  }
  const topSubjects = [...bySubject.entries()].sort((a, b) => b[1].wrong - a[1].wrong).slice(0, 10);
  const topTopics = [...byTopic.entries()].sort((a, b) => b[1].wrong - a[1].wrong).slice(0, 10);

  const exportParams = new URLSearchParams();
  if (subject) exportParams.set("subject", subject);
  exportParams.set("kind", kind);
  if (period.key === "custom") {
    if (params.from) exportParams.set("from", params.from);
    if (params.to) exportParams.set("to", params.to);
  } else {
    exportParams.set("period", period.key);
  }

  return (
    <main className="mx-auto w-full max-w-7xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
      <SectionTabs active="/owner/results" items={[{ href: "/owner/quizzes", label: "الاختبارات" }, { href: "/owner/results", label: "النتائج" }]} />
      <PageHead
        title="النتائج"
        description="نتائج مكتملة من كويزات الطلاب وجولات الامتحان ومحاولات التقييمات، مع توزيع الدرجات وأكثر مواضع الأخطاء. الإحصاءات محسوبة من أحدث 1000 نتيجة لكل نوع ضمن الفلاتر."
      >
        <ExportButton url={`/api/owner/results?${exportParams.toString()}`} fallbackName="owner-results.csv" />
      </PageHead>

      <FilterForm action="/owner/results">
        <Field label="المادة">
          <input className="input" name="subject" defaultValue={subject} placeholder="بحث بالمادة" />
        </Field>
        <Field label="النوع">
          <select className="input" name="kind" defaultValue={kind}>
            <option value="all">الكل</option>
            <option value="quiz">كويزات الطلاب</option>
            <option value="round">جولات الامتحان</option>
            <option value="attempt">محاولات التقييمات</option>
          </select>
        </Field>
        <Field label="الفترة">
          <select className="input" name="period" defaultValue={period.key === "custom" ? "30" : period.key}>
            <option value="7">آخر 7 أيام</option>
            <option value="30">آخر 30 يوم</option>
            <option value="90">آخر 90 يوم</option>
            <option value="all">الكل</option>
          </select>
        </Field>
        <Field label="من تاريخ (اختياري)">
          <input className="input" type="date" name="from" defaultValue={params.from ?? ""} />
        </Field>
        <Field label="إلى تاريخ (اختياري)">
          <input className="input" type="date" name="to" defaultValue={params.to ?? ""} />
        </Field>
      </FilterForm>
      {subject && kind !== "quiz" && kind !== "round" ? (
        <p className="text-xs text-ink-muted">ملحوظة: محاولات التقييمات مالهاش مادة مباشرة في السكيما، ففلتر المادة بيطبق على الكويزات والجولات بس.</p>
      ) : null}
      {loadError ? <div className="alert alert-error" role="alert">بعض النتائج مقدرناش نقراها دلوقتي — الأرقام المعروضة من اللي اتقرأ بس.</div> : null}

      <section className="grid gap-4 sm:grid-cols-3" aria-label="ملخص النتائج">
        <Stat label="نتائج مكتملة ضمن الفلاتر" value={results.length} detail="من أحدث 1000 لكل نوع" />
        <Stat label="متوسط النسبة" value={mean !== null ? formatPercentAr(mean) : "—"} detail="متوسط نسب الدرجات" />
        <Stat label="نسبة النجاح (50% فأكثر)" value={passRate !== null ? formatPercentAr(passRate) : "—"} detail="من النتائج المعروضة" />
      </section>

      <section className="card p-5" aria-label="توزيع الدرجات">
        <h2 className="font-extrabold text-ink">توزيع الدرجات</h2>
        {percents.length === 0 ? (
          <p className="mt-2 text-sm text-ink-muted">مفيش نتائج مكتملة ضمن الفلاتر دي.</p>
        ) : (
          <ul className="mt-3 space-y-2">
            {BUCKETS.map((bucket) => {
              const count = percents.filter((v) => v >= bucket.min && v <= bucket.max).length;
              const share = Math.round((count / percents.length) * 100);
              return (
                <li key={bucket.label} className="grid grid-cols-[110px_1fr_90px] items-center gap-3 text-sm">
                  <span className="font-bold text-ink">{bucket.label}</span>
                  <span className="h-3 overflow-hidden rounded-full bg-surface-muted" aria-hidden="true">
                    <span className="block h-full rounded-full bg-brand" style={{ width: `${share}%` }} />
                  </span>
                  <span className="tabular-nums text-ink-muted">{formatNumber(count)} ({formatPercentAr(share)})</span>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section className="grid gap-4 lg:grid-cols-2" aria-label="أكثر مواضع الأخطاء">
        <div className="card p-5">
          <h2 className="font-extrabold text-ink">أكثر المواد أخطاءً</h2>
          <p className="mt-1 text-xs text-ink-muted">تجميع من أحدث 2000 صف أخطاء (مرتبة بالأكثر تكرارًا) — مش مسح كامل للجدول.</p>
          {mistakesError ? (
            <p className="mt-2 text-sm text-danger-700">مقدرناش نقرا سجل الأخطاء.</p>
          ) : topSubjects.length === 0 ? (
            <p className="mt-2 text-sm text-ink-muted">مفيش أخطاء مسجلة مطابقة.</p>
          ) : (
            <ul className="mt-3 space-y-2 text-sm">
              {topSubjects.map(([name, entry]) => (
                <li key={name} className="flex flex-wrap justify-between gap-2 border-b border-line pb-2">
                  <span className="font-bold text-ink">{name}</span>
                  <span className="tabular-nums text-ink-muted">
                    غلط {formatNumber(entry.wrong)} · صح بعدها {formatNumber(entry.right)} · {formatNumber(entry.rows)} سؤال
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="card p-5">
          <h2 className="font-extrabold text-ink">أكثر الموضوعات أخطاءً</h2>
          <p className="mt-1 text-xs text-ink-muted">نفس التجميع المحدود، على مستوى الموضوع داخل المادة.</p>
          {topTopics.length === 0 ? (
            <p className="mt-2 text-sm text-ink-muted">مفيش موضوعات مسجلة في الأخطاء المطابقة.</p>
          ) : (
            <ul className="mt-3 space-y-2 text-sm">
              {topTopics.map(([name, entry]) => (
                <li key={name} className="flex flex-wrap justify-between gap-2 border-b border-line pb-2">
                  <span className="font-bold text-ink">{name}</span>
                  <span className="tabular-nums text-ink-muted">
                    غلط {formatNumber(entry.wrong)} · صح بعدها {formatNumber(entry.right)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      <section aria-label="أحدث النتائج">
        <h2 className="mb-3 font-extrabold text-ink">أحدث النتائج (أول 100)</h2>
        {results.length === 0 ? (
          <EmptyState title="مفيش نتائج مكتملة ضمن الفلاتر" description="وسّع الفترة أو امسح فلتر المادة." />
        ) : (
          <div className="card overflow-x-auto">
            <table className="table-clean min-w-[760px]">
              <thead>
                <tr>
                  <th scope="col">النوع</th>
                  <th scope="col">الطالب</th>
                  <th scope="col">المادة / التقييم</th>
                  <th scope="col">الدرجة</th>
                  <th scope="col">النسبة</th>
                  <th scope="col">التاريخ</th>
                </tr>
              </thead>
              <tbody>
                {results.slice(0, 100).map((row, index) => (
                  <tr key={`${row.kind}-${row.at}-${index}`}>
                    <td>{row.kind}</td>
                    <td>{row.userId ? (names.get(row.userId) ?? "طالب") : "طالب"}</td>
                    <td className="font-bold text-ink">{row.subject}</td>
                    <td className="tabular-nums">
                      {row.score !== null ? `${formatNumber(row.score)} / ${formatNumber(row.total ?? 0)}` : "—"}
                    </td>
                    <td className="tabular-nums">{formatPercentAr(row.percent)}</td>
                    <td className="whitespace-nowrap">{row.at ? formatDateTimeAr(row.at) : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </main>
  );
}
