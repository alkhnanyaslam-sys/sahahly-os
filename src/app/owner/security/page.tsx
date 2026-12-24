import type { Metadata } from "next";
import { SectionTabs } from "@/components/owner/ui";
import { Activity, Clock3, Fingerprint, Globe2, ShieldAlert } from "lucide-react";
import { requireAdminScope } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/server";
import { formatDateTimeAr, formatNumber } from "@/lib/utils";

export const metadata: Metadata = {
  title: "الأمان والسجل",
};

export const dynamic = "force-dynamic";

type LoginAuditRow = {
  id: string;
  created_at: string;
  outcome: "success" | "failure" | "blocked" | null;
  ip_address: string | null;
  user_agent: string | null;
};

function browserLabel(userAgent: string | null): string {
  if (!userAgent) return "متصفح غير معروف";
  if (/Edg\//i.test(userAgent)) return "Microsoft Edge";
  if (/Firefox\//i.test(userAgent)) return "Mozilla Firefox";
  if (/Chrome\//i.test(userAgent) && !/Chromium/i.test(userAgent)) return "Google Chrome";
  if (/Safari\//i.test(userAgent)) return "Safari";
  return "متصفح آخر";
}

function Metric({
  label,
  value,
  detail,
  icon: Icon,
}: {
  label: string;
  value: string;
  detail: string;
  icon: typeof Clock3;
}) {
  return (
    <article className="card p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="stat-label">{label}</p>
          <p className="mt-3 text-xl font-extrabold tabular-nums text-ink">{value}</p>
          <p className="mt-1 text-xs text-ink-muted">{detail}</p>
        </div>
        <span className="tile-accent">
          <Icon size={19} aria-hidden="true" />
        </span>
      </div>
    </article>
  );
}

export default async function OwnerSecurityPage() {
  await requireAdminScope("security.view");
  const admin = createAdminClient();
  const windowStart = new Date(Date.now() - 15 * 60 * 1000).toISOString();

  const [settingsResult, auditResult, failureResult] = await Promise.all([
    admin
      .from("platform_settings")
      .select("require_owner_mfa, owner_idle_timeout_seconds")
      .eq("id", 1)
      .maybeSingle(),
    admin
      .from("admin_audit_log")
      .select("id, created_at, outcome, ip_address, user_agent")
      .eq("action", "owner.login")
      .order("created_at", { ascending: false })
      .limit(10),
    admin
      .from("login_attempts")
      .select("id", { count: "exact", head: true })
      .eq("attempt_type", "failure")
      .gte("attempted_at", windowStart),
  ]);

  const settings = settingsResult.data as {
    require_owner_mfa?: boolean;
    owner_idle_timeout_seconds?: number;
  } | null;
  const loginEvents = (auditResult.data ?? []) as LoginAuditRow[];
  const hasDataError = Boolean(settingsResult.error || auditResult.error || failureResult.error);
  const timeoutSeconds = settings?.owner_idle_timeout_seconds ?? 12 * 60 * 60;
  const timeoutHours = Math.floor(timeoutSeconds / 3600);
  const timeoutMinutes = Math.floor((timeoutSeconds % 3600) / 60);
  const timeoutLabel = timeoutHours > 0
    ? `${timeoutHours} ساعة${timeoutMinutes ? ` و${timeoutMinutes} دقيقة` : ""}`
    : `${timeoutMinutes} دقيقة`;

  return (
    <main className="mx-auto max-w-7xl space-y-8 px-4 py-8 sm:px-6 lg:px-8">
      <SectionTabs active="/owner/security" items={[{ href: "/owner/audit", label: "سجل النشاط" }, { href: "/owner/security", label: "الأمان" }]} />
      <section>
        <p className="inline-flex items-center gap-2 text-sm font-bold text-brand dark:text-blue-400">
          <ShieldAlert size={16} aria-hidden="true" />
          مركز الحماية
        </p>
        <h1 className="title mt-2">الأمان والسجل</h1>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-ink-muted">
          إعدادات جلسة المالك ومحاولات الدخول الأخيرة، مع عنوان الشبكة والمتصفح.
        </p>
      </section>

      {hasDataError ? (
        <div role="status" className="alert-warning">
          تعذّر تحميل بعض سجلات الأمان. تأكد من إعداد ترحيلات بوابة المالك.
        </div>
      ) : null}
      {settings?.require_owner_mfa ? (
        <div role="alert" className="alert-warning">
          سياسة التحقق متعدد العوامل مفعّلة. تسجيل الدخول مرفوض حتى تكتمل خطوة التحقق الإضافية.
        </div>
      ) : null}

      <section aria-label="إعدادات الجلسة" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <Metric
          label="مدة الجلسة القصوى"
          value={timeoutLabel}
          detail="تنتهي جلسة المالك بعدها تلقائيًا"
          icon={Clock3}
        />
        <Metric
          label="التحقق متعدد العوامل"
          value={settings?.require_owner_mfa ? "مطلوب" : "غير مفعّل"}
          detail="حالة إعداد المنصة الحالية"
          icon={Fingerprint}
        />
        <Metric
          label="محاولات دخول فاشلة"
          value={failureResult.error ? "—" : formatNumber(failureResult.count ?? 0)}
          detail="خلال آخر 15 دقيقة"
          icon={Activity}
        />
      </section>

      <section className="card overflow-hidden">
        <div className="border-b border-line px-5 py-5">
          <h2 className="text-lg font-extrabold text-ink">سجل دخول المالك</h2>
          <p className="mt-1 text-sm text-ink-muted">آخر عشر محاولات مسجلة، دون تخزين البريد أو كلمة السر.</p>
        </div>

        {loginEvents.length > 0 ? (
          <div className="table-wrap rounded-none border-0">
            <table className="table-clean tabular-nums">
              <caption className="sr-only">سجل محاولات دخول المالك مع الوقت وعنوان الشبكة والمتصفح</caption>
              <thead>
                <tr>
                  <th scope="col" className="px-5 py-3.5">النتيجة</th>
                  <th scope="col" className="px-4 py-3.5">الوقت</th>
                  <th scope="col" className="px-4 py-3.5">عنوان IP</th>
                  <th scope="col" className="px-5 py-3.5">المتصفح</th>
                </tr>
              </thead>
              <tbody>
                {loginEvents.map((event) => {
                  const isSuccess = event.outcome === "success";
                  const label = isSuccess
                    ? "دخول ناجح"
                    : event.outcome === "blocked"
                      ? "محظور مؤقتًا"
                      : "دخول مرفوض";

                  return (
                    <tr key={event.id} className="hover:bg-surface-raised">
                      <td className="px-5 py-4">
                        <span className={isSuccess ? "badge-success" : "badge-danger"}>{label}</span>
                      </td>
                      <td className="whitespace-nowrap px-4 py-4 text-ink-soft">{formatDateTimeAr(event.created_at)}</td>
                      <td dir="ltr" className="px-4 py-4 text-left font-mono text-xs tabular-nums text-ink-soft">{event.ip_address || "—"}</td>
                      <td className="px-5 py-4">
                        <span className="inline-flex items-center gap-2 text-ink-soft">
                          <Globe2 size={15} aria-hidden="true" className="text-ink-muted" />
                          {browserLabel(event.user_agent)}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="empty-state m-4">
            <p className="text-sm font-semibold">{auditResult.error ? "السجل غير متاح حاليًا." : "مفيش محاولات دخول مسجّلة لسه."}</p>
          </div>
        )}
      </section>
    </main>
  );
}
