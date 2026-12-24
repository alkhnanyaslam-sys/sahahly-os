import type { Metadata } from "next";
import { requireAdminScope } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/server";
import { ownerTimeout } from "@/lib/owner-center";
import { EmptyState, PageHead, SectionTabs, Stat, Tone } from "@/components/owner/ui";
import { formatDateTimeAr, formatNumber } from "@/lib/utils";
import { countRows, table } from "../_data";
import {
  BroadcastActions,
  BroadcastForm,
  type AudienceScope,
  type PlanOption,
  type TargetOption,
} from "./broadcast-form";

export const metadata: Metadata = { title: "الإشعارات" };
export const dynamic = "force-dynamic";

/**
 * إشعارات المالك: إعلانات broadcasts + إشعارات المدرسين لطلبتهم
 * (notifications) + تذاكر الدعم (support_tickets) — كلها حقيقية،
 * والفراغ أو غياب الجدول بيظهر بحالته الصادقة من غير أرقام شكلية.
 */

type BroadcastRow = {
  id: string;
  title: string;
  body: string;
  audience_scope: AudienceScope;
  plan_id: string | null;
  audience_system_id?: string | null;
  audience_grade_id?: string | null;
  audience_track_id?: string | null;
  delivery_channel: "dashboard" | "whatsapp" | "both";
  status: "draft" | "published" | "archived";
  starts_at: string;
  ends_at: string | null;
  created_at: string;
};

type NotificationRow = {
  id: string;
  teacher_id: string;
  title: string;
  body: string;
  audience: "all" | "group";
  created_at: string;
};

type TicketRow = {
  id: string;
  teacher_id: string;
  subject: string;
  status: string;
  priority: string;
  created_at: string;
};

const STATUS_LABELS: Record<BroadcastRow["status"], { label: string; tone: "success" | "warning" | "quiet" }> = {
  published: { label: "منشور", tone: "success" },
  draft: { label: "مسودة", tone: "warning" },
  archived: { label: "مؤرشف", tone: "quiet" },
};

const CHANNEL_LABELS = {
  dashboard: "داخل المنصة",
  whatsapp: "واتساب",
  both: "منصة + واتساب",
} as const;

const TICKET_STATUS: Record<string, string> = {
  open: "مفتوحة",
  in_progress: "قيد المعالجة",
  waiting_for_teacher: "بانتظار المدرس",
  resolved: "اتحلت",
  closed: "مقفولة",
};

const PRIORITY_LABELS: Record<string, string> = {
  low: "منخفضة",
  normal: "عادية",
  high: "عالية",
  urgent: "عاجلة",
};

export default async function OwnerNotificationsPage({
  searchParams,
}: {
  searchParams: Promise<{ view?: string }>;
}) {
  const view = (await searchParams).view === "announcements" ? "announcements" : "notifications";
  await requireAdminScope("notifications.manage");
  const admin = createAdminClient();
  const nowIso = new Date().toISOString();

  const [broadcastsFull, notifications, tickets, plans, systems, grades, tracks, openTickets, publishedCount, draftCount] =
    await Promise.all([
      // أعمدة استهداف 057؛ لو مش مطبّقة نرجع للاختيار القديم تحت بدل كسر الصفحة.
      table(admin, "broadcasts")
        .select("id, title, body, audience_scope, plan_id, audience_system_id, audience_grade_id, audience_track_id, delivery_channel, status, starts_at, ends_at, created_at")
        .order("created_at", { ascending: false })
        .limit(50)
        .abortSignal(ownerTimeout()),
      table(admin, "notifications")
        .select("id, teacher_id, title, body, audience, created_at")
        .order("created_at", { ascending: false })
        .limit(20)
        .abortSignal(ownerTimeout()),
      table(admin, "support_tickets")
        .select("id, teacher_id, subject, status, priority, created_at")
        .order("created_at", { ascending: false })
        .limit(20)
        .abortSignal(ownerTimeout()),
      table(admin, "plans")
        .select("id, name")
        .eq("is_active", true)
        .order("sort_order", { ascending: true })
        .abortSignal(ownerTimeout()),
      table(admin, "education_systems")
        .select("id, name")
        .eq("is_active", true)
        .order("sort_order", { ascending: true })
        .abortSignal(ownerTimeout()),
      table(admin, "education_grades")
        .select("id, name, stage_id")
        .order("sort_order", { ascending: true })
        .abortSignal(ownerTimeout()),
      table(admin, "education_tracks")
        .select("id, name, grade_id")
        .order("sort_order", { ascending: true })
        .abortSignal(ownerTimeout()),
      countRows(
        table(admin, "support_tickets")
          .select("id", { count: "exact", head: true })
          .in("status", ["open", "in_progress"])
      ),
      countRows(
        table(admin, "broadcasts")
          .select("id", { count: "exact", head: true })
          .eq("status", "published")
          .lte("starts_at", nowIso)
          .or(`ends_at.is.null,ends_at.gt.${nowIso}`)
      ),
      countRows(
        table(admin, "broadcasts").select("id", { count: "exact", head: true }).eq("status", "draft")
      ),
    ]);

  // قبل migration 057 أعمدة الاستهداف مش موجودة: نعرض الإعلانات القديمة
  // كما هي ونعلن أن الاستهداف الجديد غير متاح بعد، من غير كسر الصفحة.
  const targetingAvailable = !broadcastsFull.error;
  const broadcasts = targetingAvailable
    ? broadcastsFull
    : await table(admin, "broadcasts")
        .select("id, title, body, audience_scope, plan_id, delivery_channel, status, starts_at, ends_at, created_at")
        .order("created_at", { ascending: false })
        .limit(50)
        .abortSignal(ownerTimeout());
  const broadcastRows = (broadcasts.data ?? []) as BroadcastRow[];
  const systemOptions = ((systems.data ?? []) as TargetOption[]).filter((row) => row.id && row.name);
  const gradeOptions = ((grades.data ?? []) as { id: string; name: string; stage_id: string }[])
    .filter((row) => row.id && row.name)
    .map((row) => ({ id: row.id, name: row.name, parentId: row.stage_id }));
  const trackOptions = ((tracks.data ?? []) as { id: string; name: string; grade_id: string }[])
    .filter((row) => row.id && row.name)
    .map((row) => ({ id: row.id, name: row.name, parentId: row.grade_id }));
  const systemNames = new Map(systemOptions.map((row) => [row.id, row.name]));
  const gradeNames = new Map(gradeOptions.map((row) => [row.id, row.name]));
  const trackNames = new Map(trackOptions.map((row) => [row.id, row.name]));
  const planOptions = ((plans.data ?? []) as PlanOption[]).filter((plan) => plan.id && plan.name);
  const planNames = new Map(planOptions.map((plan) => [plan.id, plan.name]));
  const audienceLabel = (row: BroadcastRow): string => {
    switch (row.audience_scope) {
      case "students":
        return "الطلاب فقط";
      case "teachers":
        return "المدرسون فقط";
      case "plan":
        return `خطة ${row.plan_id ? (planNames.get(row.plan_id) ?? row.plan_id) : "—"}`;
      case "system":
        return `نظام ${row.audience_system_id ? (systemNames.get(row.audience_system_id) ?? "—") : "—"}`;
      case "grade":
        return `صف ${row.audience_grade_id ? (gradeNames.get(row.audience_grade_id) ?? "—") : "—"}`;
      case "track":
        return `شعبة ${row.audience_track_id ? (trackNames.get(row.audience_track_id) ?? "—") : "—"}`;
      default:
        return "الكل (طلاب ومدرسون)";
    }
  };
  const notificationRows = (notifications.data ?? []) as NotificationRow[];
  const ticketRows = (tickets.data ?? []) as TicketRow[];

  // أسماء المدرسين لأحدث الإشعارات والتذاكر (استعلام واحد مجمع).
  const teacherIds = [
    ...new Set([
      ...notificationRows.map((row) => row.teacher_id),
      ...ticketRows.map((row) => row.teacher_id),
    ]),
  ];
  let teacherNames = new Map<string, string>();
  if (teacherIds.length > 0) {
    const { data } = await table(admin, "teachers")
      .select("id, name")
      .in("id", teacherIds)
      .abortSignal(ownerTimeout());
    teacherNames = new Map(
      ((data ?? []) as { id: string; name: string }[]).map((row) => [row.id, row.name])
    );
  }

  return (
    <main className="flex flex-col gap-4">
      <div className="order-1 space-y-4">
        <PageHead
          title={view === "announcements" ? "إعلانات المنصة" : "إشعارات الطلاب والمدرسين"}
          description={view === "announcements" ? "استهدف المدرسين وحدهم، أو الطلاب وحدهم، أو الكل، أو صف/نظام/شعبة — مع معاينة حية وتفعيل/إيقاف وسجل." : "ابعت إشعارًا فوريًا للمدرسين وحدهم، أو الطلاب وحدهم، أو الكل، أو صف/نظام/شعبة معينة — مع معاينة وسجل كامل."}
        />
        <SectionTabs
          active={`/owner/notifications?view=${view}`}
          items={[
            { href: "/owner/notifications?view=notifications", label: "إشعارات الطلاب والمدرسين" },
            { href: "/owner/notifications?view=announcements", label: "إعلانات المنصة" },
          ]}
        />
      </div>

      <section aria-label="ملخص الإشعارات" className="order-2 grid gap-4 sm:grid-cols-3">
        <Stat
          label="إعلانات منشورة وسارية"
          value={publishedCount.count === null ? "—" : publishedCount.count}
          detail={publishedCount.error ? "جدول الإعلانات غير متاح حاليًا" : "ضمن فترة سريانها الآن"}
        />
        <Stat
          label="مسودات إعلانات"
          value={draftCount.count === null ? "—" : draftCount.count}
          detail={draftCount.error ? "جدول الإعلانات غير متاح حاليًا" : "لسه ما اتنشرتش"}
        />
        <Stat
          label="تذاكر دعم مفتوحة"
          value={openTickets.count === null ? "—" : openTickets.count}
          detail={openTickets.error ? "جدول التذاكر غير متاح حاليًا" : "مفتوحة أو قيد المعالجة"}
        />
      </section>

      <section id="announcements" className={`card scroll-mt-24 p-5 ${view === "announcements" ? "order-3" : "order-5"}`}>
        <h2 className="text-lg font-extrabold text-ink">إعلان جديد</h2>
        <p className="mb-4 text-sm text-ink-muted">
          اكتب الإعلان، اختار جمهوره (الكل/الطلاب فقط/المدرسون فقط/خطة/نظام/صف/شعبة)، راجع
          المعاينة، وبعدين فعّله أو احفظه مسودة. مفيش بانر ترحيب افتراضي مفعّل — أي إعلان بيبدأ
          من هنا بس، وكل إجراء بيتسجل في سجل النشاط.
        </p>
        {broadcasts.error ? (
          <p role="alert" className="alert alert-warning">
            جدول الإعلانات (broadcasts) غير متاح في قاعدة البيانات الحالية — غالبًا migration 003
            لسه ما اتطبقتش. النموذج هيشتغل أول ما الجدول يبقى موجود، ومفيش حاجة هتتحفظ قبل كده.
          </p>
        ) : null}
        <div className="mt-4">
          <BroadcastForm
            plans={planOptions}
            systems={systemOptions}
            grades={gradeOptions}
            tracks={trackOptions}
            targetingAvailable={targetingAvailable}
          />
        </div>
      </section>

      <section className={`card p-5 ${view === "announcements" ? "order-4" : "order-6"}`}>
        <h2 className="text-lg font-extrabold text-ink">إعلانات المالك</h2>
        <p className="mb-3 text-sm text-ink-muted">أحدث {formatNumber(50)} إعلان — نشر وأرشفة من غير حذف.</p>
        {broadcasts.error ? (
          <EmptyState
            title="جدول الإعلانات غير متاح"
            description="طبّق migration 003 عشان الإعلانات تتخزن وتظهر هنا."
          />
        ) : broadcastRows.length === 0 ? (
          <EmptyState
            title="لا توجد إعلانات بعد"
            description="أول إعلان تنشئه من النموذج اللي فوق هيظهر هنا بحالته."
          />
        ) : (
          <div className="table-wrap overflow-x-auto">
            <table className="table-clean w-full text-sm">
              <thead>
                <tr>
                  <th>الإعلان</th>
                  <th>الجمهور</th>
                  <th>القناة</th>
                  <th>الحالة</th>
                  <th>السريان</th>
                  <th>إجراءات</th>
                </tr>
              </thead>
              <tbody>
                {broadcastRows.map((row) => (
                  <tr key={row.id}>
                    <td>
                      <span className="block font-bold text-ink">{row.title}</span>
                      <span className="block max-w-md truncate text-xs text-ink-muted">{row.body}</span>
                    </td>
                    <td>{audienceLabel(row)}</td>
                    <td>{CHANNEL_LABELS[row.delivery_channel]}</td>
                    <td>
                      <Tone tone={STATUS_LABELS[row.status].tone}>{STATUS_LABELS[row.status].label}</Tone>
                    </td>
                    <td className="whitespace-nowrap text-xs text-ink-muted">
                      من {formatDateTimeAr(row.starts_at)}
                      {row.ends_at ? ` إلى ${formatDateTimeAr(row.ends_at)}` : ""}
                    </td>
                    <td>
                      <BroadcastActions id={row.id} status={row.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className={`grid gap-4 xl:grid-cols-2 ${view === "announcements" ? "order-5" : "order-3"}`}>
        <article className="card p-5">
          <h2 className="text-lg font-extrabold text-ink">تذاكر الدعم</h2>
          <p className="mb-3 text-sm text-ink-muted">أحدث تذاكر المدرسين وحالتها.</p>
          {tickets.error ? (
            <EmptyState
              title="جدول التذاكر غير متاح"
              description="support_tickets لسه مش مطبّقة في قاعدة البيانات الحالية."
            />
          ) : ticketRows.length === 0 ? (
            <EmptyState title="لا توجد تذاكر دعم" description="مفيش مدرس فتح تذكرة لحد دلوقتي." />
          ) : (
            <ul className="divide-y divide-line text-sm">
              {ticketRows.map((row) => (
                <li key={row.id} className="flex flex-wrap items-center gap-2 py-2.5">
                  <span className="min-w-0">
                    <span className="block truncate font-bold text-ink">{row.subject}</span>
                    <span className="block text-xs text-ink-muted">
                      {teacherNames.get(row.teacher_id) ?? "مدرس"} · أولوية {PRIORITY_LABELS[row.priority] ?? row.priority}
                    </span>
                  </span>
                  <Tone tone={row.status === "open" ? "danger" : row.status === "in_progress" ? "warning" : "quiet"}>
                    {TICKET_STATUS[row.status] ?? row.status}
                  </Tone>
                  <span className="ms-auto text-xs text-ink-muted">{formatDateTimeAr(row.created_at)}</span>
                </li>
              ))}
            </ul>
          )}
        </article>

        <article className="card p-5">
          <h2 className="text-lg font-extrabold text-ink">إشعارات المدرسين لطلبتهم</h2>
          <p className="mb-3 text-sm text-ink-muted">أحدث ما كتبه المدرسون داخل المنصة.</p>
          {notifications.error ? (
            <EmptyState title="تعذّر تحميل إشعارات المدرسين" />
          ) : notificationRows.length === 0 ? (
            <EmptyState title="لا توجد إشعارات مدرسين بعد" />
          ) : (
            <ul className="divide-y divide-line text-sm">
              {notificationRows.map((row) => (
                <li key={row.id} className="py-2.5">
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="font-bold text-ink">{row.title}</span>
                    <Tone tone="brand">{row.audience === "all" ? "كل طلبته" : "مجموعة"}</Tone>
                    <span className="ms-auto text-xs text-ink-muted">{formatDateTimeAr(row.created_at)}</span>
                  </span>
                  <span className="mt-0.5 block truncate text-xs text-ink-muted">
                    {teacherNames.get(row.teacher_id) ?? "مدرس"} · {row.body}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </article>
      </section>
    </main>
  );
}
