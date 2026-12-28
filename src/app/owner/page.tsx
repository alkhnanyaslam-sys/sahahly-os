import type { Metadata } from "next";
import DemoIcon, { type DemoIconName } from "@/components/owner/DemoIcon";
import Link from "next/link";
import { adminHasScope, requireAdminScope, type AdminScope } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/server";
import { deltaPercent, ownerTimeout } from "@/lib/owner-center";
import {EmptyState, SectionCard, Stat, Tone, SectionTabs } from "@/components/owner/ui";
import { Metric, OwnerCard, OwnerHead, OwnerRows } from "./_demo";
import ThemeToggle from "@/components/ThemeToggle";
import { OwnerTourButton } from "./owner-tour";
import { formatDateAr, formatDateTimeAr, formatNumber } from "@/lib/utils";
import {
  autoGrain,
  bankSubjectsCache,
  bucketize,
  countRows,
  fetchTimestamps,
  ownerRange,
  printableCache,
  table,
  RANGE_OPTIONS,
} from "./_data";
import { CHART_COLORS, DistributionChart, TimeSeriesChart } from "./_charts";

export const metadata: Metadata = { title: "نظرة عامة" };
export const dynamic = "force-dynamic";

/**
 * الرئيسية التنفيذية: مؤشرات حقيقية بعدّادات head وكاشات ملخص فقط —
 * مفيش مسح question_bank ولا أرقام تقديرية. فلترة الفترة بتغيّر
 * عدّادات «في الفترة» والمقارنة والرسوم للكيانات المؤرخة فعلًا.
 */

type AuditRow = {
  id: string;
  action: string;
  entity_type: string;
  entity_id: string | null;
  outcome?: string | null;
  created_at: string;
};

async function recentAudit(admin: ReturnType<typeof createAdminClient>): Promise<AuditRow[]> {
  const withOutcome = await table(admin, "admin_audit_log")
    .select("id, action, entity_type, entity_id, outcome, created_at")
    .order("created_at", { ascending: false })
    .limit(8)
    .abortSignal(ownerTimeout());
  if (!withOutcome.error && withOutcome.data) return withOutcome.data as AuditRow[];
  // بيئة لسه ما طبّقتش عمود outcome (migration 003): ارجع للأعمدة الأساسية.
  const basic = await table(admin, "admin_audit_log")
    .select("id, action, entity_type, entity_id, created_at")
    .order("created_at", { ascending: false })
    .limit(8)
    .abortSignal(ownerTimeout());
  return (basic.data ?? []) as AuditRow[];
}

export default async function OwnerDashboardPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const actor = await requireAdminScope("dashboard.view");
  // كل قسم واستعلامه بنطاقه: dashboard.view وحدها لا تعرض تدقيقًا ولا
  // مستخدمين ولا اشتراكات ولا استيرادًا لأدوار خارج نطاقها.
  const can = (scope: AdminScope) => adminHasScope(actor, scope);
  const canUsers = can("users.view");
  const canContent = can("content.view");
  const canBooks = can("books.view");
  const canQuizzes = can("quizzes.view");
  const canSubs = can("subscriptions.manage") || can("payments.view");
  const canJobs = can("ingestion.manage") || can("jobs.view");
  const canAudit = can("audit.view");
  const canNotif = can("notifications.manage");
  const emptyCount = Promise.resolve({ count: null, error: false });
  const emptyPaged = Promise.resolve({ rows: [] as string[], truncated: false, error: false });
  const emptyRows = Promise.resolve({ data: [] as never[], error: null });
  const params = await searchParams;
  const range = ownerRange(params);
  const admin = createAdminClient();
  const fromIso = range.from.toISOString();
  const toIso = range.to.toISOString();
  const prevFromIso = range.prevFrom.toISOString();
  const prevToIso = range.prevTo.toISOString();
  const nowIso = new Date().toISOString();

  // عدّاد إجمالي + فترة + فترة سابقة لجدول مؤرخ (head:true فقط).
  const dated = (tableName: string, idColumn = "id", allowed = true) => !allowed ? [emptyCount, emptyCount, emptyCount] as const : [
    countRows(table(admin, tableName).select(idColumn, { count: "exact", head: true })),
    countRows(
      table(admin, tableName)
        .select(idColumn, { count: "exact", head: true })
        .gte("created_at", fromIso)
        .lt("created_at", toIso)
    ),
    countRows(
      table(admin, tableName)
        .select(idColumn, { count: "exact", head: true })
        .gte("created_at", prevFromIso)
        .lt("created_at", prevToIso)
    ),
  ] as const;

  const [
    teachersTotal, teachersPeriod, teachersPrev,
    platformTotal, platformPeriod, platformPrev,
    centerTotal, centerPeriod, centerPrev,
    quizTotal, quizSubmittedTotal, quizSubmittedPeriod, quizSubmittedPrev,
    sourceBooks, libraryBooks,
    activeEntitlements, pendingJobs,
    subjectsCache, printable,
    teacherStamps, profileStamps, quizStamps,
    auditRows, latestTeachers, latestProfiles, latestQuizzes,
  ] = await Promise.all([
    ...dated("teachers", "id", canUsers),
    ...dated("student_profiles", "user_id", canUsers),
    ...dated("students", "id", canUsers),
    canQuizzes ? countRows(table(admin, "quiz_sessions").select("id", { count: "exact", head: true })) : emptyCount,
    canQuizzes ? countRows(
      table(admin, "quiz_sessions").select("id", { count: "exact", head: true }).eq("status", "submitted")
    ) : emptyCount,
    canQuizzes ? countRows(
      table(admin, "quiz_sessions")
        .select("id", { count: "exact", head: true })
        .eq("status", "submitted")
        .gte("finished_at", fromIso)
        .lt("finished_at", toIso)
    ) : emptyCount,
    canQuizzes ? countRows(
      table(admin, "quiz_sessions")
        .select("id", { count: "exact", head: true })
        .eq("status", "submitted")
        .gte("finished_at", prevFromIso)
        .lt("finished_at", prevToIso)
    ) : emptyCount,
    canBooks ? countRows(table(admin, "source_books").select("id", { count: "exact", head: true })) : emptyCount,
    canBooks ? countRows(table(admin, "library_books").select("id", { count: "exact", head: true })) : emptyCount,
    canSubs ? countRows(
      table(admin, "account_entitlements")
        .select("id", { count: "exact", head: true })
        .eq("status", "active")
        .or(`ends_at.is.null,ends_at.gt.${nowIso}`)
    ) : emptyCount,
    canJobs ? countRows(
      table(admin, "ingestion_jobs")
        .select("id", { count: "exact", head: true })
        .in("status", ["QUEUED", "PROCESSING"])
    ) : emptyCount,
    canContent ? bankSubjectsCache(admin) : Promise.resolve({ rows: [], total: 0, computedAt: null, error: false }),
    canContent ? printableCache(admin) : Promise.resolve({ printable: 0, waiting: 0, computedAt: null, empty: true, error: false }),
    canUsers ? fetchTimestamps(admin, "teachers", "created_at", range.from, range.to) : emptyPaged,
    canUsers ? fetchTimestamps(admin, "student_profiles", "created_at", range.from, range.to) : emptyPaged,
    canQuizzes ? fetchTimestamps(admin, "quiz_sessions", "finished_at", range.from, range.to, (q) =>
      q.eq("status", "submitted")
    ) : emptyPaged,
    canAudit ? recentAudit(admin) : Promise.resolve([] as AuditRow[]),
    canUsers ? table(admin, "teachers")
      .select("id, name, subject, created_at")
      .order("created_at", { ascending: false })
      .limit(5)
      .abortSignal(ownerTimeout()) : emptyRows,
    canUsers ? table(admin, "student_profiles")
      .select("user_id, full_name, country, created_at")
      .order("created_at", { ascending: false })
      .limit(5)
      .abortSignal(ownerTimeout()) : emptyRows,
    canQuizzes ? table(admin, "quiz_sessions")
      .select("id, subject, status, score, num_questions, created_at")
      .order("created_at", { ascending: false })
      .limit(5)
      .abortSignal(ownerTimeout()) : emptyRows,
  ]);

  const grain = autoGrain(range.from, range.to);
  const growth = bucketize(
    { teachers: teacherStamps.rows, students: profileStamps.rows },
    range.from,
    range.to,
    grain
  );
  const quizSeries = bucketize({ quizzes: quizStamps.rows }, range.from, range.to, grain);
  const truncated = teacherStamps.truncated || profileStamps.truncated || quizStamps.truncated;

  const booksTotal =
    sourceBooks.count === null && libraryBooks.count === null
      ? null
      : (sourceBooks.count ?? 0) + (libraryBooks.count ?? 0);

  const periodDetail = (period: number | null) =>
    period === null ? "تعذّر عدّ الفترة" : `+${formatNumber(period)} في الفترة (${range.label})`;
  const delta = (period: number | null, prev: number | null) =>
    period === null || prev === null ? undefined : deltaPercent(period, prev);
  const value = (count: number | null) => (count === null ? "—" : count);

  const quickActions = (
    [
      { href: "/owner/questions/new", label: "إضافة سؤال", icon: "plus", scope: "content.manage" },
      { href: "/owner/ingestion", label: "استيراد أسئلة", icon: "bot", scope: "ingestion.manage" },
      { href: "/owner/users", label: "المستخدمون", icon: "users", scope: "users.view" },
      { href: "/owner/notifications", label: "إرسال إشعار", icon: "bell", scope: "notifications.manage" },
      { href: "/owner/quality", label: "مراجعة الجودة", icon: "shield", scope: "content.review" },
    ] as { href: string; label: string; icon: DemoIconName; scope: AdminScope }[]
  ).filter((action) => adminHasScope(actor, action.scope));

  return (
    <main className="space-y-4">
      <SectionTabs active="/owner" items={[{ href: "/owner", label: "نظرة عامة" }, { href: "/owner/analytics", label: "التحليلات" }]} />
      {params.denied ? (
        <div className="nz-x-alert warning" role="alert">
          الصفحة اللي طلبتها مش ضمن صلاحيات دورك الإداري، فحوّلناك للنظرة العامة.
        </div>
      ) : null}
      <OwnerHead
        back={false}
        title="نظرة عامة على المنصة"
        sub="لوحة مالك نظملي — أرقام حقيقية من المنصة، وتحكم كامل في كل قسم."
        icon="home"
        extra={
          <nav aria-label="فلترة الفترة" className="flex flex-wrap gap-1">
            {RANGE_OPTIONS.map((option) => (
              <Link
                key={option.key}
                href={option.key === "30d" ? "/owner" : `/owner?range=${option.key}`}
                aria-current={range.key === option.key ? "page" : undefined}
                className={range.key === option.key ? "nz-x-btn sm" : "nz-x-ghost"}
              >
                {option.label}
              </Link>
            ))}
          </nav>
        }
      />
      <div className="nz-x-quick" id="x-owner-quick">
        {canNotif ? (
          <>
            <Link href="/owner/notifications?view=notifications" className="nz-x-btn teal">
              <DemoIcon name="bell" size={18} /> إشعارات الطلاب والمدرسين
            </Link>
            <Link href="/owner/notifications?view=announcements" className="nz-x-btn amber">
              <DemoIcon name="spark" size={18} /> إعلان في المنصة
            </Link>
          </>
        ) : null}
        <OwnerTourButton />
        <ThemeToggle variant="owner" />
        {quickActions.map(({ href, label, icon }) => (
          <Link key={href} href={href} className="nz-x-ghost">
            <DemoIcon name={icon} size={16} />
            {label}
          </Link>
        ))}
      </div>
      <div className="nz-x-metrics">
        {canUsers ? <Metric label="الطلاب" href="/owner/students" value={platformTotal.count === null ? "—" : formatNumber(platformTotal.count)} detail={periodDetail(platformPeriod.count)} /> : null}
        {canUsers ? <Metric label="المدرسون" href="/owner/teachers" value={teachersTotal.count === null ? "—" : formatNumber(teachersTotal.count)} detail={periodDetail(teachersPeriod.count)} /> : null}
        {canContent ? <Metric label="أسئلة البنك" href="/owner/questions" value={subjectsCache.error || subjectsCache.rows.length === 0 ? "—" : formatNumber(subjectsCache.total)} detail={subjectsCache.rows.length ? `جاهز في ${formatNumber(subjectsCache.rows.length)} مادة` : "كاش الملخص غير متاح حاليًا"} /> : null}
        {canSubs ? <Metric label="اشتراكات مفعّلة" href="/owner/subscriptions" value={activeEntitlements.count === null ? "—" : formatNumber(activeEntitlements.count)} detail="تفعيل واتساب يدوي" /> : null}
      </div>
      <div className="nz-x-grid nz-x-g-main" style={{ marginBottom: "1rem" }}>
        {canUsers ? (
        <OwnerCard title={`نمو الطلاب (${range.label})`}>
          {profileStamps.error ? (
            <EmptyState title="تعذّر تحميل بيانات النمو" description="جرّب تحديث الصفحة بعد شوية." />
          ) : (
            <div className="nz-x-bars">
              {growth.slice(-12).map((bucket, index) => {
                const max = Math.max(1, ...growth.map((b) => Number(b.students ?? 0)));
                const val = Number(bucket.students ?? 0);
                return (
                  <div className="col" key={index}>
                    <b className="small" style={{ fontVariantNumeric: "tabular-nums" }}>{formatNumber(val)}</b>
                    <i style={{ height: `${Math.max(4, (val / max) * 100)}%` }} />
                    <span>{String(bucket.label ?? "")}</span>
                  </div>
                );
              })}
            </div>
          )}
        </OwnerCard>
        ) : null}
        {canAudit ? (
        <OwnerCard title="أحدث نشاط">
          <OwnerRows
            emptyText="لا يوجد نشاط إداري مسجل بعد."
            rows={auditRows.slice(0, 5).map((row) => ({
              key: row.id,
              title: row.action,
              meta: `${row.entity_type} • ${formatDateTimeAr(row.created_at)}`,
            }))}
          />
          <Link href="/owner/audit" className="nz-x-ghost" style={{ marginTop: ".8rem" }}>
            سجل النشاط والأمان كاملًا
          </Link>
        </OwnerCard>
        ) : null}
      </div>
      <section aria-label="مؤشرات المنصة" className="nz-x-metrics">
        {canUsers ? (<Stat
          icon="users" tone="brand"
          label="المدرسون"
          value={value(teachersTotal.count)}
          detail={periodDetail(teachersPeriod.count)}
          delta={delta(teachersPeriod.count, teachersPrev.count)}
          href="/owner/teachers"
        />) : null}
        {canUsers ? (<Stat
          icon="grad" tone="teal"
          label="طلاب المنصة"
          value={value(platformTotal.count)}
          detail={periodDetail(platformPeriod.count)}
          delta={delta(platformPeriod.count, platformPrev.count)}
          href="/owner/students"
        />) : null}
        {canUsers ? (<Stat
          icon="landmark" tone="violet"
          label="طلاب السناتر"
          value={value(centerTotal.count)}
          detail={periodDetail(centerPeriod.count)}
          delta={delta(centerPeriod.count, centerPrev.count)}
          href="/owner/students"
        />) : null}
        {canContent ? (<Stat
          icon="database" tone="brand"
          label="أسئلة البنك الجاهزة"
          value={subjectsCache.error || subjectsCache.rows.length === 0 ? "—" : subjectsCache.total}
          detail={
            subjectsCache.error
              ? "كاش ملخص المواد غير متاح حاليًا"
              : subjectsCache.rows.length === 0
                ? "كاش الملخص فاضي — لم يُحسب بعد"
                : `في ${formatNumber(subjectsCache.rows.length)} مادة${
                    subjectsCache.computedAt ? ` · آخر حساب ${formatDateAr(subjectsCache.computedAt)}` : ""
                  }`
          }
          href="/owner/questions"
        />) : null}
        {canContent ? (<Stat
          icon="clock" tone="violet"
          label="أسئلة بانتظار الجاهزية"
          value={printable.error || printable.empty ? "—" : printable.waiting}
          detail={
            printable.error
              ? "كاش عدّادات الطباعة غير متاح حاليًا"
              : printable.empty
                ? "كاش عدّادات الطباعة فاضي — لم يُحسب بعد"
                : `مقابل ${formatNumber(printable.printable)} جاهزة للطالب العادي`
          }
          href="/owner/quality"
        />) : null}
        {canBooks ? (<Stat
          icon="book" tone="navy"
          label="الكتب والمصادر"
          value={value(booksTotal)}
          detail={`مصادر مسجلة ${sourceBooks.count === null ? "—" : formatNumber(sourceBooks.count)} · مكتبة الكتب الرسمية ${
            libraryBooks.count === null ? "—" : formatNumber(libraryBooks.count)
          }`}
          href="/owner/books"
        />) : null}
        {canQuizzes ? (<Stat
          icon="clipboard" tone="teal"
          label="اختبارات الطلاب"
          value={value(quizTotal.count)}
          detail={`مكتملة ${quizSubmittedTotal.count === null ? "—" : formatNumber(quizSubmittedTotal.count)} · ${periodDetail(quizSubmittedPeriod.count)}`}
          delta={delta(quizSubmittedPeriod.count, quizSubmittedPrev.count)}
          href="/owner/quizzes"
        />) : null}
        {canSubs ? (<Stat
          icon="crown" tone="brand"
          label="اشتراكات مفعّلة"
          value={value(activeEntitlements.count)}
          detail={
            activeEntitlements.error
              ? "جدول الاستحقاقات غير متاح حاليًا"
              : "استحقاقات نشطة وسارية الآن"
          }
          href="/owner/subscriptions"
        />) : null}
        {canJobs ? (<Stat
          icon="bot" tone="navy"
          label="مهام استيراد معلّقة"
          value={value(pendingJobs.count)}
          detail={
            pendingJobs.error
              ? "جداول الاستيراد غير مطبّقة أو غير متاحة"
              : "في الانتظار أو قيد المعالجة الآن"
          }
          href="/owner/ingestion"
        />) : null}
      </section>

      {truncated ? (
        <p role="status" className="nz-x-alert warning">
          الرسوم مبنية على أول {formatNumber(10000)} سجل في الفترة (سقف حماية لقاعدة البيانات) —
          العدّادات العلوية كاملة، لكن توزيع الرسم قد لا يشمل ما بعد السقف.
        </p>
      ) : null}

      <section className="grid gap-4 xl:grid-cols-2">
        {canUsers ? (
        <SectionCard
          title="نمو المستخدمين"
          description={`تسجيلات المدرسين وطلاب المنصة — ${range.label}.`}
          icon="chart"
          tone="brand"
        >
          {teacherStamps.error && profileStamps.error ? (
            <EmptyState title="تعذّر تحميل بيانات النمو" description="جرّب تحديث الصفحة بعد شوية." />
          ) : (
            <TimeSeriesChart
              data={growth}
              series={[
                { key: "teachers", label: "مدرسون جدد", color: CHART_COLORS[0] },
                { key: "students", label: "طلاب منصة جدد", color: CHART_COLORS[1] },
              ]}
            />
          )}
        </SectionCard>
        ) : null}

        {canQuizzes ? (
        <SectionCard
          title="اختبارات مكتملة"
          description={`جلسات سلّمها الطلاب فعلًا — ${range.label}.`}
          icon="trophy"
          tone="teal"
        >
          {quizStamps.error ? (
            <EmptyState title="تعذّر تحميل بيانات الاختبارات" description="جرّب تحديث الصفحة بعد شوية." />
          ) : (
            <TimeSeriesChart
              data={quizSeries}
              kind="area"
              series={[{ key: "quizzes", label: "اختبار مكتمل", color: CHART_COLORS[0] }]}
            />
          )}
        </SectionCard>
        ) : null}
      </section>

      <section className="grid gap-4 xl:grid-cols-2">
        {canContent ? (
        <SectionCard
          title="توزيع الأسئلة على المواد"
          description="من كاش ملخص البنك — أكبر 10 مواد."
          icon="book"
          tone="violet"
          action={<Link href="/owner/subjects" className="nz-x-ghost shrink-0">كل المواد</Link>}
        >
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
        </SectionCard>
        ) : null}

        {canAudit ? (
        <SectionCard
          title="أحدث النشاط الإداري"
          description="من سجل تدقيق المالك."
          icon="doc"
          tone="navy"
          action={<Link href="/owner/audit" className="nz-x-ghost shrink-0">السجل كاملًا</Link>}
        >
          {auditRows.length === 0 ? (
            <EmptyState title="لا يوجد نشاط إداري مسجل بعد" />
          ) : (
            <OwnerRows
              rows={auditRows.map((row) => ({
                key: row.id,
                title: <span dir="ltr">{row.action}</span>,
                meta: formatDateTimeAr(row.created_at),
                actions: (
                  <>
                    <Tone tone="quiet">{row.entity_type}</Tone>
                    {row.outcome ? (
                      <Tone tone={row.outcome === "success" ? "success" : row.outcome === "blocked" ? "danger" : "warning"}>
                        {row.outcome === "success" ? "نجح" : row.outcome === "blocked" ? "محجوب" : "فشل"}
                      </Tone>
                    ) : null}
                  </>
                ),
              }))}
            />
          )}
        </SectionCard>
        ) : null}
      </section>

      <section className="grid gap-4 lg:grid-cols-3">
        {canUsers ? (
<SectionCard
          title="أحدث المدرسين"
          icon="users"
          tone="brand"
          action={<Link href="/owner/teachers" className="nz-x-ghost shrink-0">الكل</Link>}
        >
          {(latestTeachers.data ?? []).length === 0 ? (
            <EmptyState title="لا يوجد مدرسون بعد" />
          ) : (
            <OwnerRows
              rows={(latestTeachers.data as { id: string; name: string; subject: string | null; created_at: string }[]).map((row) => ({
                key: row.id,
                title: row.name,
                meta: row.subject ?? "—",
                actions: <span className="text-xs nz-x-muted">{formatDateAr(row.created_at)}</span>,
              }))}
            />
          )}
        </SectionCard>
        ) : null}

        {canUsers ? (
<SectionCard
          title="أحدث طلاب المنصة"
          icon="grad"
          tone="teal"
          action={<Link href="/owner/students" className="nz-x-ghost shrink-0">الكل</Link>}
        >
          {(latestProfiles.data ?? []).length === 0 ? (
            <EmptyState title="لا يوجد طلاب منصة بعد" />
          ) : (
            <OwnerRows
              rows={(latestProfiles.data as { user_id: string; full_name: string; country: string | null; created_at: string }[]).map((row) => ({
                key: row.user_id,
                title: row.full_name,
                meta: row.country ?? "—",
                actions: <span className="text-xs nz-x-muted">{formatDateAr(row.created_at)}</span>,
              }))}
            />
          )}
        </SectionCard>
        ) : null}

        {canQuizzes ? (
<SectionCard
          title="أحدث الاختبارات"
          icon="clipboard"
          tone="violet"
          action={<Link href="/owner/quizzes" className="nz-x-ghost shrink-0">الكل</Link>}
        >
          {(latestQuizzes.data ?? []).length === 0 ? (
            <EmptyState title="لا توجد اختبارات بعد" />
          ) : (
            <OwnerRows
              rows={(latestQuizzes.data as { id: string; subject: string; status: string; score: number | null; num_questions: number; created_at: string }[]).map((row) => ({
                key: row.id,
                title: row.subject,
                meta:
                  row.status === "submitted"
                    ? `مكتمل · الدرجة ${row.score === null ? "—" : formatNumber(row.score)} من ${formatNumber(row.num_questions)} سؤال`
                    : row.status,
                actions: <span className="text-xs nz-x-muted">{formatDateAr(row.created_at)}</span>,
              }))}
            />
          )}
        </SectionCard>
        ) : null}
      </section>
    </main>
  );
}
