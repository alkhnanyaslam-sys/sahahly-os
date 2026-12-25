import type { Metadata } from "next";
import Link from "next/link";
import {
  BadgeCheck,
  BarChart3,
  Bell,
  BookOpen,
  Building2,
  ClipboardList,
  FileQuestion,
  FileUp,
  GraduationCap,
  Hourglass,
  Library,
  ListChecks,
  Plus,
  ScrollText,
  Trophy,
  Home,
  Map as MapIcon,
  Sparkles,
  UserCheck,
  Users,
} from "lucide-react";
import { adminHasScope, requireAdminScope, type AdminScope } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/server";
import { deltaPercent, ownerTimeout } from "@/lib/owner-center";
import {EmptyState, SectionCard, Stat, Tone, SectionTabs } from "@/components/owner/ui";
import { Metric, OwnerCard, OwnerHead, OwnerRows } from "./_demo";
import ThemeToggle from "@/components/ThemeToggle";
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
  const params = await searchParams;
  const range = ownerRange(params);
  const admin = createAdminClient();
  const fromIso = range.from.toISOString();
  const toIso = range.to.toISOString();
  const prevFromIso = range.prevFrom.toISOString();
  const prevToIso = range.prevTo.toISOString();
  const nowIso = new Date().toISOString();

  // عدّاد إجمالي + فترة + فترة سابقة لجدول مؤرخ (head:true فقط).
  const dated = (tableName: string, idColumn = "id") => [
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
    ...dated("teachers"),
    ...dated("student_profiles", "user_id"),
    ...dated("students"),
    countRows(table(admin, "quiz_sessions").select("id", { count: "exact", head: true })),
    countRows(
      table(admin, "quiz_sessions").select("id", { count: "exact", head: true }).eq("status", "submitted")
    ),
    countRows(
      table(admin, "quiz_sessions")
        .select("id", { count: "exact", head: true })
        .eq("status", "submitted")
        .gte("finished_at", fromIso)
        .lt("finished_at", toIso)
    ),
    countRows(
      table(admin, "quiz_sessions")
        .select("id", { count: "exact", head: true })
        .eq("status", "submitted")
        .gte("finished_at", prevFromIso)
        .lt("finished_at", prevToIso)
    ),
    countRows(table(admin, "source_books").select("id", { count: "exact", head: true })),
    countRows(table(admin, "library_books").select("id", { count: "exact", head: true })),
    countRows(
      table(admin, "account_entitlements")
        .select("id", { count: "exact", head: true })
        .eq("status", "active")
        .or(`ends_at.is.null,ends_at.gt.${nowIso}`)
    ),
    countRows(
      table(admin, "ingestion_jobs")
        .select("id", { count: "exact", head: true })
        .in("status", ["QUEUED", "PROCESSING"])
    ),
    bankSubjectsCache(admin),
    printableCache(admin),
    fetchTimestamps(admin, "teachers", "created_at", range.from, range.to),
    fetchTimestamps(admin, "student_profiles", "created_at", range.from, range.to),
    fetchTimestamps(admin, "quiz_sessions", "finished_at", range.from, range.to, (q) =>
      q.eq("status", "submitted")
    ),
    recentAudit(admin),
    table(admin, "teachers")
      .select("id, name, subject, created_at")
      .order("created_at", { ascending: false })
      .limit(5)
      .abortSignal(ownerTimeout()),
    table(admin, "student_profiles")
      .select("user_id, full_name, country, created_at")
      .order("created_at", { ascending: false })
      .limit(5)
      .abortSignal(ownerTimeout()),
    table(admin, "quiz_sessions")
      .select("id, subject, status, score, num_questions, created_at")
      .order("created_at", { ascending: false })
      .limit(5)
      .abortSignal(ownerTimeout()),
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
      { href: "/owner/questions/new", label: "إضافة سؤال", icon: Plus, scope: "content.manage" },
      { href: "/owner/ingestion", label: "استيراد أسئلة", icon: FileUp, scope: "ingestion.manage" },
      { href: "/owner/users", label: "المستخدمون", icon: Users, scope: "users.view" },
      { href: "/owner/notifications", label: "إرسال إشعار", icon: Bell, scope: "notifications.manage" },
      { href: "/owner/quality", label: "مراجعة الجودة", icon: ListChecks, scope: "content.review" },
    ] as { href: string; label: string; icon: typeof Plus; scope: AdminScope }[]
  ).filter((action) => adminHasScope(actor, action.scope));

  return (
    <main className="space-y-4">
      <SectionTabs active="/owner" items={[{ href: "/owner", label: "نظرة عامة" }, { href: "/owner/analytics", label: "التحليلات" }]} />
      {params.denied ? (
        <div className="alert alert-warning" role="alert">
          الصفحة اللي طلبتها مش ضمن صلاحيات دورك الإداري، فحوّلناك للنظرة العامة.
        </div>
      ) : null}
      <OwnerHead
        title="نظرة عامة على المنصة"
        sub="لوحة مالك نظملي — أرقام حقيقية من المنصة، وتحكم كامل في كل قسم."
        icon={Home}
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
        <Link href="/owner/notifications?view=notifications" className="nz-x-btn teal">
          <Bell size={18} aria-hidden="true" /> إشعارات الطلاب والمدرسين
        </Link>
        <Link href="/owner/notifications?view=announcements" className="nz-x-btn amber">
          <Sparkles size={18} aria-hidden="true" /> إعلان في المنصة
        </Link>
        <Link href="/owner/analytics" className="nz-x-ghost">
          <MapIcon size={18} aria-hidden="true" /> جولة المالك
        </Link>
        <ThemeToggle variant="demo" className="nz-x-ghost" />
        {quickActions.map(({ href, label, icon: Icon }) => (
          <Link key={href} href={href} className="nz-x-ghost">
            <Icon size={16} aria-hidden="true" />
            {label}
          </Link>
        ))}
      </div>
      <div className="nz-x-metrics">
        <Metric label="الطلاب" href="/owner/students" value={platformTotal.count === null ? "—" : formatNumber(platformTotal.count)} detail={periodDetail(platformPeriod.count)} />
        <Metric label="المدرسون" href="/owner/teachers" value={teachersTotal.count === null ? "—" : formatNumber(teachersTotal.count)} detail={periodDetail(teachersPeriod.count)} />
        <Metric label="أسئلة البنك" href="/owner/questions" value={subjectsCache.error || subjectsCache.rows.length === 0 ? "—" : formatNumber(subjectsCache.total)} detail={subjectsCache.rows.length ? `جاهز في ${formatNumber(subjectsCache.rows.length)} مادة` : "كاش الملخص غير متاح حاليًا"} />
        <Metric label="اشتراكات مفعّلة" href="/owner/subscriptions" value={activeEntitlements.count === null ? "—" : formatNumber(activeEntitlements.count)} detail="تفعيل واتساب يدوي" />
      </div>
      <div className="nz-x-grid nz-x-g-main" style={{ marginBottom: "1rem" }}>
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
      </div>
      <section aria-label="مؤشرات المنصة" className="nz-x-metrics">
        <Stat
          icon={UserCheck} tone="brand"
          label="المدرسون"
          value={value(teachersTotal.count)}
          detail={periodDetail(teachersPeriod.count)}
          delta={delta(teachersPeriod.count, teachersPrev.count)}
          href="/owner/teachers"
        />
        <Stat
          icon={GraduationCap} tone="teal"
          label="طلاب المنصة"
          value={value(platformTotal.count)}
          detail={periodDetail(platformPeriod.count)}
          delta={delta(platformPeriod.count, platformPrev.count)}
          href="/owner/students"
        />
        <Stat
          icon={Building2} tone="violet"
          label="طلاب السناتر"
          value={value(centerTotal.count)}
          detail={periodDetail(centerPeriod.count)}
          delta={delta(centerPeriod.count, centerPrev.count)}
          href="/owner/students"
        />
        <Stat
          icon={FileQuestion} tone="brand"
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
        />
        <Stat
          icon={Hourglass} tone="violet"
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
        />
        <Stat
          icon={BookOpen} tone="navy"
          label="الكتب والمصادر"
          value={value(booksTotal)}
          detail={`مصادر مسجلة ${sourceBooks.count === null ? "—" : formatNumber(sourceBooks.count)} · مكتبة الكتب الرسمية ${
            libraryBooks.count === null ? "—" : formatNumber(libraryBooks.count)
          }`}
          href="/owner/books"
        />
        <Stat
          icon={ClipboardList} tone="teal"
          label="اختبارات الطلاب"
          value={value(quizTotal.count)}
          detail={`مكتملة ${quizSubmittedTotal.count === null ? "—" : formatNumber(quizSubmittedTotal.count)} · ${periodDetail(quizSubmittedPeriod.count)}`}
          delta={delta(quizSubmittedPeriod.count, quizSubmittedPrev.count)}
          href="/owner/quizzes"
        />
        <Stat
          icon={BadgeCheck} tone="brand"
          label="اشتراكات مفعّلة"
          value={value(activeEntitlements.count)}
          detail={
            activeEntitlements.error
              ? "جدول الاستحقاقات غير متاح حاليًا"
              : "استحقاقات نشطة وسارية الآن"
          }
          href="/owner/subscriptions"
        />
        <Stat
          icon={FileUp} tone="navy"
          label="مهام استيراد معلّقة"
          value={value(pendingJobs.count)}
          detail={
            pendingJobs.error
              ? "جداول الاستيراد غير مطبّقة أو غير متاحة"
              : "في الانتظار أو قيد المعالجة الآن"
          }
          href="/owner/ingestion"
        />
      </section>

      {truncated ? (
        <p role="status" className="alert alert-warning">
          الرسوم مبنية على أول {formatNumber(10000)} سجل في الفترة (سقف حماية لقاعدة البيانات) —
          العدّادات العلوية كاملة، لكن توزيع الرسم قد لا يشمل ما بعد السقف.
        </p>
      ) : null}

      <section className="grid gap-4 xl:grid-cols-2">
        <SectionCard
          title="نمو المستخدمين"
          description={`تسجيلات المدرسين وطلاب المنصة — ${range.label}.`}
          icon={BarChart3}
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

        <SectionCard
          title="اختبارات مكتملة"
          description={`جلسات سلّمها الطلاب فعلًا — ${range.label}.`}
          icon={Trophy}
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
      </section>

      <section className="grid gap-4 xl:grid-cols-2">
        <SectionCard
          title="توزيع الأسئلة على المواد"
          description="من كاش ملخص البنك — أكبر 10 مواد."
          icon={Library}
          tone="violet"
          action={<Link href="/owner/subjects" className="btn btn-ghost shrink-0">كل المواد</Link>}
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

        <SectionCard
          title="أحدث النشاط الإداري"
          description="من سجل تدقيق المالك."
          icon={ScrollText}
          tone="navy"
          action={<Link href="/owner/audit" className="btn btn-ghost shrink-0">السجل كاملًا</Link>}
        >
          {auditRows.length === 0 ? (
            <EmptyState title="لا يوجد نشاط إداري مسجل بعد" />
          ) : (
            <ul className="divide-y divide-line">
              {auditRows.map((row) => (
                <li key={row.id} className="flex flex-wrap items-center gap-2 py-2.5 text-sm">
                  <span className="font-bold text-ink" dir="ltr">{row.action}</span>
                  <Tone tone="quiet">{row.entity_type}</Tone>
                  {row.outcome ? (
                    <Tone tone={row.outcome === "success" ? "success" : row.outcome === "blocked" ? "danger" : "warning"}>
                      {row.outcome === "success" ? "نجح" : row.outcome === "blocked" ? "محجوب" : "فشل"}
                    </Tone>
                  ) : null}
                  <span className="ms-auto text-xs text-ink-muted">{formatDateTimeAr(row.created_at)}</span>
                </li>
              ))}
            </ul>
          )}
        </SectionCard>
      </section>

      <section className="grid gap-4 lg:grid-cols-3">
        <SectionCard
          title="أحدث المدرسين"
          icon={UserCheck}
          tone="brand"
          action={<Link href="/owner/teachers" className="btn btn-ghost shrink-0">الكل</Link>}
        >
          {(latestTeachers.data ?? []).length === 0 ? (
            <EmptyState title="لا يوجد مدرسون بعد" />
          ) : (
            <ul className="divide-y divide-line text-sm">
              {(latestTeachers.data as { id: string; name: string; subject: string | null; created_at: string }[]).map((row) => (
                <li key={row.id} className="flex items-center justify-between gap-3 py-2.5">
                  <span className="min-w-0">
                    <span className="block truncate font-bold text-ink">{row.name}</span>
                    <span className="block truncate text-xs text-ink-muted">{row.subject ?? "—"}</span>
                  </span>
                  <span className="shrink-0 text-xs text-ink-muted">{formatDateAr(row.created_at)}</span>
                </li>
              ))}
            </ul>
          )}
        </SectionCard>

        <SectionCard
          title="أحدث طلاب المنصة"
          icon={GraduationCap}
          tone="teal"
          action={<Link href="/owner/students" className="btn btn-ghost shrink-0">الكل</Link>}
        >
          {(latestProfiles.data ?? []).length === 0 ? (
            <EmptyState title="لا يوجد طلاب منصة بعد" />
          ) : (
            <ul className="divide-y divide-line text-sm">
              {(latestProfiles.data as { user_id: string; full_name: string; country: string | null; created_at: string }[]).map((row) => (
                <li key={row.user_id} className="flex items-center justify-between gap-3 py-2.5">
                  <span className="min-w-0">
                    <span className="block truncate font-bold text-ink">{row.full_name}</span>
                    <span className="block truncate text-xs text-ink-muted">{row.country ?? "—"}</span>
                  </span>
                  <span className="shrink-0 text-xs text-ink-muted">{formatDateAr(row.created_at)}</span>
                </li>
              ))}
            </ul>
          )}
        </SectionCard>

        <SectionCard
          title="أحدث الاختبارات"
          icon={ClipboardList}
          tone="violet"
          action={<Link href="/owner/quizzes" className="btn btn-ghost shrink-0">الكل</Link>}
        >
          {(latestQuizzes.data ?? []).length === 0 ? (
            <EmptyState title="لا توجد اختبارات بعد" />
          ) : (
            <ul className="divide-y divide-line text-sm">
              {(latestQuizzes.data as { id: string; subject: string; status: string; score: number | null; num_questions: number; created_at: string }[]).map((row) => (
                <li key={row.id} className="flex items-center justify-between gap-3 py-2.5">
                  <span className="min-w-0">
                    <span className="block truncate font-bold text-ink">{row.subject}</span>
                    <span className="block text-xs text-ink-muted">
                      {row.status === "submitted"
                        ? `مكتمل · الدرجة ${row.score === null ? "—" : formatNumber(row.score)} من ${formatNumber(row.num_questions)} سؤال`
                        : row.status}
                    </span>
                  </span>
                  <span className="shrink-0 text-xs text-ink-muted">{formatDateAr(row.created_at)}</span>
                </li>
              ))}
            </ul>
          )}
        </SectionCard>
      </section>
    </main>
  );
}
