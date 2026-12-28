import type { Metadata } from "next";
import Link from "next/link";
import { requireAdminScope } from "@/lib/auth";
import { formatMoney, getPlatformSettings } from "@/lib/platform-settings";
import { createAdminClient } from "@/lib/supabase/server";
import { ownerTimeout } from "@/lib/owner-center";
import {EmptyState, Field, FilterForm, Stat, SectionTabs } from "@/components/owner/ui";
import { OwnerHead } from "../_demo";
import { formatDateAr, formatMonthLabel, formatNumber } from "@/lib/utils";
import {
  autoGrain,
  bankSubjectsCache,
  bucketize,
  cairoMonthKey,
  countRows,
  fetchPaged,
  fetchTimestamps,
  ownerRange,
  table,
  RANGE_OPTIONS,
  type Grain,
} from "../_data";
import { CHART_COLORS, DistributionChart, TimeSeriesChart } from "../_charts";
import { usageSummary, USAGE_EVENT_LABELS, type UsageEvent } from "@/lib/usage-analytics";

export const metadata: Metadata = { title: "التحليلات" };
export const dynamic = "force-dynamic";

/**
 * تحليلات المنصة بفلترة فترة (جاهزة أو مخصصة from/to) وحبيبات
 * يومي/أسبوعي/شهري. كل رقم من جدوله الحقيقي؛ المدفوعات هنا هي
 * مدفوعات طلاب السناتر المسجلة عند المدرسين، مش إيراد المنصة.
 */

type QuizRow = {
  subject: string;
  score: number | null;
  num_questions: number;
  finished_at: string | null;
};

const GRAIN_LABELS: Record<Grain, string> = {
  hour: "بالساعة",
  day: "يوميًا",
  week: "أسبوعيًا",
  month: "شهريًا",
};

export default async function OwnerAnalyticsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireAdminScope("analytics.view");
  const { currency } = await getPlatformSettings();
  const params = await searchParams;
  const range = ownerRange(params);
  const admin = createAdminClient();
  const fromIso = range.from.toISOString();
  const toIso = range.to.toISOString();

  const grainParam = typeof params.grain === "string" ? params.grain : "";
  const grain: Grain =
    grainParam === "day" || grainParam === "week" || grainParam === "month"
      ? grainParam
      : autoGrain(range.from, range.to);

  const [
    teachersPeriod, profilesPeriod, quizzesCreated, quizzesSubmitted,
    teacherStamps, profileStamps, quizCreatedStamps,
    submittedRows, stageRows, stages, subjectsCache, paymentRows,
  ] = await Promise.all([
    countRows(
      table(admin, "teachers").select("id", { count: "exact", head: true })
        .gte("created_at", fromIso).lt("created_at", toIso)
    ),
    countRows(
      table(admin, "student_profiles").select("user_id", { count: "exact", head: true })
        .gte("created_at", fromIso).lt("created_at", toIso)
    ),
    countRows(
      table(admin, "quiz_sessions").select("id", { count: "exact", head: true })
        .gte("created_at", fromIso).lt("created_at", toIso)
    ),
    countRows(
      table(admin, "quiz_sessions").select("id", { count: "exact", head: true })
        .eq("status", "submitted").gte("finished_at", fromIso).lt("finished_at", toIso)
    ),
    fetchTimestamps(admin, "teachers", "created_at", range.from, range.to),
    fetchTimestamps(admin, "student_profiles", "created_at", range.from, range.to),
    fetchTimestamps(admin, "quiz_sessions", "created_at", range.from, range.to),
    // نتائج الفترة: درجة خام + عدد أسئلة + مادة + وقت التسليم.
    fetchPaged<QuizRow>((start, end) =>
      table(admin, "quiz_sessions")
        .select("subject, score, num_questions, finished_at")
        .eq("status", "submitted")
        .gte("finished_at", fromIso)
        .lt("finished_at", toIso)
        .order("finished_at", { ascending: true })
        .range(start, end)
    ),
    // توزيع المراحل: stage_id بس، بصفحات وبسقف معلن.
    fetchPaged<{ stage_id: string | null }>((start, end) =>
      table(admin, "student_profiles")
        .select("stage_id")
        .order("created_at", { ascending: true })
        .range(start, end)
    ),
    table(admin, "education_stages")
      .select("id, name, sort_order")
      .order("sort_order", { ascending: true })
      .abortSignal(ownerTimeout()),
    bankSubjectsCache(admin),
    // مدفوعات السناتر بالشهر (month بصيغة YYYY-MM) داخل الفترة.
    fetchPaged<{ month: string; amount: number; status: string }>((start, end) =>
      table(admin, "payments")
        .select("month, amount, status")
        .in("status", ["paid", "partial"])
        .gte("month", cairoMonthKey(range.from))
        .lte("month", cairoMonthKey(new Date(range.to.getTime() - 1)))
        .order("month", { ascending: true })
        .range(start, end)
    ),
  ]);

  const activity = bucketize(
    {
      quizzes: quizCreatedStamps.rows,
      registrations: [...teacherStamps.rows, ...profileStamps.rows],
    },
    range.from,
    range.to,
    grain
  );
  const submittedStamps = submittedRows.rows
    .map((row) => row.finished_at)
    .filter((value): value is string => Boolean(value));
  const submittedSeries = bucketize({ submitted: submittedStamps }, range.from, range.to, grain);

  // متوسط النتائج: الدرجة خام (سؤال الوزارة ممكن بدرجتين) فبنعرض
  // متوسط الدرجة ومتوسط الدرجة لكل سؤال، مش نسبة مئوية مخترعة.
  const scored = submittedRows.rows.filter((row) => typeof row.score === "number");
  const avgScore = scored.length
    ? scored.reduce((sum, row) => sum + (row.score ?? 0), 0) / scored.length
    : null;
  const perQuestion = scored.filter((row) => row.num_questions > 0);
  const avgPerQuestion = perQuestion.length
    ? perQuestion.reduce((sum, row) => sum + (row.score ?? 0) / row.num_questions, 0) /
      perQuestion.length
    : null;
  const completionRate =
    quizzesCreated.count && quizzesSubmitted.count !== null
      ? Math.round((quizzesSubmitted.count / quizzesCreated.count) * 100)
      : null;

  // توزيع مواد الاختبارات المكتملة في الفترة.
  const quizSubjects = new Map<string, number>();
  for (const row of submittedRows.rows) {
    quizSubjects.set(row.subject, (quizSubjects.get(row.subject) ?? 0) + 1);
  }
  const quizSubjectData = [...quizSubjects.entries()]
    .map(([label, value]) => ({ label, value }))
    .sort((a, b) => b.value - a.value)
    .slice(0, 10);

  // توزيع المراحل بأسمائها الحقيقية.
  const stageNames = new Map<string, string>(
    ((stages.data ?? []) as { id: string; name: string }[]).map((row) => [row.id, row.name])
  );
  const stageCounts = new Map<string, number>();
  for (const row of stageRows.rows) {
    const label = row.stage_id ? (stageNames.get(row.stage_id) ?? "مرحلة غير معروفة") : "غير محددة";
    stageCounts.set(label, (stageCounts.get(label) ?? 0) + 1);
  }
  const stageData = [...stageCounts.entries()]
    .map(([label, value]) => ({ label, value }))
    .sort((a, b) => b.value - a.value);

  // المدفوعات بالشهر.
  const paymentsByMonth = new Map<string, number>();
  for (const row of paymentRows.rows) {
    paymentsByMonth.set(row.month, (paymentsByMonth.get(row.month) ?? 0) + (Number(row.amount) || 0));
  }
  const paymentData = [...paymentsByMonth.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([month, value]) => ({ label: formatMonthLabel(month), value: Math.round(value) }));
  const paymentsTotal = paymentData.reduce((sum, row) => sum + row.value, 0);

  // استخدام مجمّع يحترم الخصوصية (آخر 14 يوم): عدّادات يوم×قسم×دور
  // فقط، بلا معرّفات ولا تتبع. جدول صغير واستعلام خفيف.
  const usage = await usageSummary(14);
  const usageByEvent = new Map<string, number>();
  const usageByDay = new Map<string, number>();
  for (const row of usage.rows) {
    usageByEvent.set(row.event, (usageByEvent.get(row.event) ?? 0) + Number(row.cnt || 0));
    usageByDay.set(row.day, (usageByDay.get(row.day) ?? 0) + Number(row.cnt || 0));
  }
  const usageEventData = [...usageByEvent.entries()]
    .map(([event, value]) => ({
      label: USAGE_EVENT_LABELS[event as UsageEvent] ?? "قسم آخر",
      value,
    }))
    .sort((a, b) => b.value - a.value);
  const usageDayData = [...usageByDay.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([day, value]) => ({ label: day, value }));

  const truncated =
    teacherStamps.truncated || profileStamps.truncated || quizCreatedStamps.truncated ||
    submittedRows.truncated || stageRows.truncated || paymentRows.truncated;

  const fromValue = typeof params.from === "string" ? params.from : "";
  const toValue = typeof params.to === "string" ? params.to : "";

  return (
    <main className="space-y-4">
      <SectionTabs active="/owner/analytics" items={[{ href: "/owner", label: "نظرة عامة" }, { href: "/owner/analytics", label: "التحليلات" }]} />
      <OwnerHead
        title="التحليلات"
        sub={`نشاط ونتائج وتوزيعات حقيقية — الفترة الحالية: ${range.label} (${formatDateAr(range.from)} إلى ${formatDateAr(new Date(range.to.getTime() - 1))}).`}
      />

      <nav aria-label="فترات جاهزة" className="nz-x-quick">
        {RANGE_OPTIONS.map((option) => (
          <Link
            key={option.key}
            href={`/owner/analytics?range=${option.key}&grain=${grain}`}
            aria-current={range.key === option.key ? "page" : undefined}
            className={range.key === option.key ? "nz-x-btn sm" : "nz-x-ghost"}
          >
            {option.label}
          </Link>
        ))}
      </nav>

      <FilterForm action="/owner/analytics">
        <input type="hidden" name="range" value="custom" />
        <Field label="من تاريخ">
          <input type="date" name="from" defaultValue={fromValue} className="nz-x-input" required />
        </Field>
        <Field label="إلى تاريخ (شامل)">
          <input type="date" name="to" defaultValue={toValue} className="nz-x-input" required />
        </Field>
        <Field label="حبيبات النشاط">
          <select name="grain" defaultValue={grain} className="nz-x-input">
            <option value="day">يوميًا</option>
            <option value="week">أسبوعيًا</option>
            <option value="month">شهريًا</option>
          </select>
        </Field>
      </FilterForm>

      <section aria-label="ملخص الفترة" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat
          label="تسجيلات جديدة"
          value={
            teachersPeriod.count === null && profilesPeriod.count === null
              ? "—"
              : (teachersPeriod.count ?? 0) + (profilesPeriod.count ?? 0)
          }
          detail={`مدرسون ${teachersPeriod.count === null ? "—" : formatNumber(teachersPeriod.count)} · طلاب منصة ${
            profilesPeriod.count === null ? "—" : formatNumber(profilesPeriod.count)
          }`}
          href="/owner/users"
        />
        <Stat
          label="اختبارات بدأت"
          value={quizzesCreated.count === null ? "—" : quizzesCreated.count}
          detail={`اكتمل منها ${quizzesSubmitted.count === null ? "—" : formatNumber(quizzesSubmitted.count)}${
            completionRate === null ? "" : ` (${formatNumber(completionRate)}% نسبة إكمال تقريبية بالفترة)`
          }`}
          href="/owner/quizzes"
        />
        <Stat
          label="متوسط الدرجة الخام"
          value={avgScore === null ? "—" : formatNumber(avgScore, { maximumFractionDigits: 1 })}
          detail={
            scored.length === 0
              ? "لا توجد نتائج مسلّمة في الفترة"
              : `من ${formatNumber(scored.length)} نتيجة · متوسط الدرجة لكل سؤال ${
                  avgPerQuestion === null ? "—" : formatNumber(avgPerQuestion, { maximumFractionDigits: 2 })
                }`
          }
          href="/owner/results"
        />
        <Stat
          label="مدفوعات سناتر مسجلة"
          value={paymentRows.error ? "—" : formatMoney(paymentsTotal, currency)}
          detail={
            paymentRows.error
              ? "جدول المدفوعات غير متاح حاليًا"
              : paymentRows.rows.length === 0
                ? "لا مدفوعات مسجلة في الفترة"
                : `من ${formatNumber(paymentRows.rows.length)} دفعة مدفوعة/جزئية عند المدرسين`
          }
          href="/owner/payments"
        />
      </section>

      {truncated ? (
        <p role="status" className="nz-x-alert warning">
          بعض الرسوم مبنية على أول {formatNumber(10000)} سجل (سقف حماية لقاعدة البيانات) —
          العدّادات العلوية كاملة، والتوزيعات قد لا تشمل ما بعد السقف.
        </p>
      ) : null}

      <section className="grid gap-4 xl:grid-cols-2">
        <article className="nz-x-card nz-x-mb">
          <h3>النشاط {GRAIN_LABELS[grain]}</h3>
          <p className="mb-3 text-sm nz-x-muted">اختبارات بدأت مقابل تسجيلات جديدة (مدرسون + طلاب منصة).</p>
          {quizCreatedStamps.error && teacherStamps.error && profileStamps.error ? (
            <EmptyState title="تعذّر تحميل بيانات النشاط" description="جرّب تحديث الصفحة بعد شوية." />
          ) : (
            <TimeSeriesChart
              data={activity}
              series={[
                { key: "quizzes", label: "اختبارات بدأت", color: CHART_COLORS[0] },
                { key: "registrations", label: "تسجيلات جديدة", color: CHART_COLORS[1] },
              ]}
            />
          )}
        </article>

        <article className="nz-x-card nz-x-mb">
          <h3>اختبارات مكتملة {GRAIN_LABELS[grain]}</h3>
          <p className="mb-3 text-sm nz-x-muted">جلسات سلّمها الطلاب فعلًا في الفترة.</p>
          {submittedRows.error ? (
            <EmptyState title="تعذّر تحميل النتائج" description="جرّب تحديث الصفحة بعد شوية." />
          ) : submittedRows.rows.length === 0 ? (
            <EmptyState title="لا اختبارات مكتملة في الفترة" description="وسّع الفترة أو جرّب فترة تانية." />
          ) : (
            <TimeSeriesChart
              data={submittedSeries}
              kind="area"
              series={[{ key: "submitted", label: "اختبار مكتمل", color: CHART_COLORS[0] }]}
            />
          )}
        </article>
      </section>

      <section className="grid gap-4 xl:grid-cols-2">
        <article className="nz-x-card nz-x-mb">
          <h3>توزيع طلاب المنصة على المراحل</h3>
          <p className="mb-3 text-sm nz-x-muted">
            كل ملفات الطلاب الحالية ({formatNumber(stageRows.rows.length)} ملف
            {stageRows.truncated ? " — أول سقف الحماية فقط" : ""}).
          </p>
          {stageRows.error ? (
            <EmptyState title="تعذّر تحميل توزيع المراحل" />
          ) : stageData.length === 0 ? (
            <EmptyState title="لا يوجد طلاب منصة بعد" />
          ) : (
            <DistributionChart data={stageData} valueLabel="طالب" />
          )}
        </article>

        <article className="nz-x-card nz-x-mb">
          <h3>مواد الاختبارات المكتملة</h3>
          <p className="mb-3 text-sm nz-x-muted">أكبر 10 مواد في الفترة حسب الجلسات المسلّمة.</p>
          {quizSubjectData.length === 0 ? (
            <EmptyState title="لا نتائج في الفترة" description="التوزيع بيظهر أول ما تتسلّم اختبارات." />
          ) : (
            <DistributionChart data={quizSubjectData} valueLabel="اختبار مكتمل" />
          )}
        </article>
      </section>

      <section className="grid gap-4 xl:grid-cols-2">
        <article className="nz-x-card nz-x-mb">
          <div className="mb-3 flex items-center justify-between gap-3">
            <div>
              <h3>أسئلة البنك الجاهزة بالمواد</h3>
              <p className="text-sm nz-x-muted">من كاش ملخص البنك — أكبر 10 مواد.</p>
            </div>
            <Link href="/owner/subjects" className="nz-x-ghost shrink-0">كل المواد</Link>
          </div>
          {subjectsCache.error || subjectsCache.rows.length === 0 ? (
            <EmptyState
              title="لا توجد بيانات مواد في الكاش"
              description="الكاش بيتحسب دوريًا من البنك؛ لو فضل فاضي راجع مهام العدّادات."
            />
          ) : (
            <DistributionChart
              data={subjectsCache.rows.slice(0, 10).map((row) => ({ label: row.subject, value: row.count }))}
              valueLabel="سؤال جاهز"
            />
          )}
        </article>

        <article className="nz-x-card nz-x-mb">
          <div className="mb-3 flex items-center justify-between gap-3">
            <div>
              <h3>مدفوعات السناتر بالشهر</h3>
              <p className="text-sm nz-x-muted">
                ما سجّله المدرسون من مدفوعات طلابهم (مدفوع/جزئي) — دي مش إيرادات المنصة.
              </p>
            </div>
            <Link href="/owner/payments" className="nz-x-ghost shrink-0">المدفوعات</Link>
          </div>
          {paymentRows.error ? (
            <EmptyState title="تعذّر تحميل المدفوعات" description="جدول المدفوعات غير متاح حاليًا." />
          ) : paymentData.length === 0 ? (
            <EmptyState
              title="لا توجد مدفوعات مسجلة في الفترة"
              description="أول ما المدرسون يسجّلوا مدفوعات طلابهم هتظهر هنا بالشهر."
            />
          ) : (
            <>
              <DistributionChart data={paymentData} valueLabel="جنيه مسجل" />
              <div className="nz-x-table-wrap mt-4 overflow-x-auto">
                <table className="nz-x-table w-full text-sm">
                  <thead>
                    <tr><th>الشهر</th><th>المسجل</th></tr>
                  </thead>
                  <tbody>
                    {paymentData.map((row) => (
                      <tr key={row.label}>
                        <td>{row.label}</td>
                        <td className="tabular-nums">{formatMoney(row.value, currency)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </article>
      </section>

      <section className="grid gap-4 xl:grid-cols-2" aria-label="استخدام مجمّع">
        <article className="nz-x-card nz-x-mb">
          <h3>استخدام الأقسام — آخر 14 يوم (مجمّع)</h3>
          <p className="mb-3 text-sm nz-x-muted">
            زيارة قسم مرة واحدة في اليوم لكل جهاز مسجّل. عدّادات مجمّعة فقط:
            لا معرّف مستخدم ولا IP ولا كوكيز تتبع ولا خدمة خارجية.
          </p>
          {usage.error ? (
            <EmptyState
              title="عدّادات الاستخدام غير متاحة"
              description="جدول usage_daily محتاج هجرة 069 مطبّقة في قاعدة البيانات."
            />
          ) : usageEventData.length === 0 ? (
            <EmptyState
              title="لا زيارات مجمّعة بعد"
              description="العدّ بيبدأ من أول دخول طالب أو مدرس أو مالك بعد النشر."
            />
          ) : (
            <DistributionChart data={usageEventData} valueLabel="زيارة قسم/يوم" />
          )}
        </article>
        <article className="nz-x-card nz-x-mb">
          <h3>إجمالي الاستخدام اليومي المجمّع</h3>
          <p className="mb-3 text-sm nz-x-muted">مجموع زيارات الأقسام كل يوم (بتوقيت القاهرة).</p>
          {usage.error || usageDayData.length === 0 ? (
            <EmptyState title="لا بيانات يومية بعد" />
          ) : (
            <div className="nz-x-table-wrap overflow-x-auto">
              <table className="nz-x-table w-full text-sm">
                <thead>
                  <tr><th>اليوم</th><th>زيارات أقسام</th></tr>
                </thead>
                <tbody>
                  {usageDayData.map((row) => (
                    <tr key={row.label}>
                      <td className="tabular-nums">{row.label}</td>
                      <td className="tabular-nums">{formatNumber(row.value)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </article>
      </section>
    </main>
  );
}
