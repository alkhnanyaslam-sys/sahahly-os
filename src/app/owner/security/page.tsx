import Link from "next/link";
import type { Metadata } from "next";
import DemoIcon, { type DemoIconName } from "@/components/owner/DemoIcon";
import { SectionTabs } from "@/components/owner/ui";
import MfaPanel from "@/components/owner/MfaPanel";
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
  icon: DemoIconName;
}) {
  return (
    <article className="nz-x-card nz-x-mb">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="stat-label">{label}</p>
          <p className="mt-3 text-xl font-extrabold tabular-nums nz-x-ink">{value}</p>
          <p className="mt-1 text-xs nz-x-muted">{detail}</p>
        </div>
        <span className="nz-x-tile">
          <DemoIcon name={Icon} size={19} />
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
    <main className="space-y-4">
      <SectionTabs active="/owner/security" items={[{ href: "/owner/audit", label: "سجل النشاط" }, { href: "/owner/security", label: "الأمان" }]} />
      <section>
        <Link href="/owner" className="nz-back-bar">رجوع للنظرة العامة</Link>
        <p className="inline-flex items-center gap-2 text-sm font-bold nz-x-blue">
          <DemoIcon name="shield" size={16} />
          مركز الحماية
        </p>
        <h1 className="title mt-2">الأمان والسجل</h1>
        <p className="mt-2 max-w-2xl text-sm leading-6 nz-x-muted">
          إعدادات جلسة المالك ومحاولات الدخول الأخيرة، مع عنوان الشبكة والمتصفح.
        </p>
      </section>

      {hasDataError ? (
        <div role="status" className="nz-x-alert warning">
          تعذّر تحميل بعض سجلات الأمان. تأكد من إعداد ترحيلات بوابة المالك.
        </div>
      ) : null}
      {settings?.require_owner_mfa ? (
        <div role="status" className="nz-x-alert warning">
          علم سياسة التحقق متعدد العوامل مفعّل في الإعدادات. هو لوحده ما
          بيقفلش الدخول: الكود بيبقى مطلوبًا بس لمن سجّل عامل TOTP من
          اللوحة اللي تحت، ففعّله من هناك عشان يشتغل فعليًا.
        </div>
      ) : null}

      <section aria-label="إعدادات الجلسة" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <Metric
          label="مدة الجلسة القصوى"
          value={timeoutLabel}
          detail="تنتهي جلسة المالك بعدها تلقائيًا"
          icon="clock"
        />
        <Metric
          label="التحقق متعدد العوامل"
          value={settings?.require_owner_mfa ? "سياسة مفعّلة" : "اختياري"}
          detail="الكود مطلوب لمن سجّل عامل TOTP"
          icon="lock"
        />
        <Metric
          label="محاولات دخول فاشلة"
          value={failureResult.error ? "—" : formatNumber(failureResult.count ?? 0)}
          detail="خلال آخر 15 دقيقة"
          icon="chart"
        />
      </section>

      <MfaPanel />

      <section className="nz-x-card overflow-hidden">
        <div className="border-b nz-x-line px-5 py-5">
          <h3>سجل دخول المالك</h3>
          <p className="mt-1 text-sm nz-x-muted">آخر عشر محاولات مسجلة، دون تخزين البريد أو كلمة السر.</p>
        </div>

        {loginEvents.length > 0 ? (
          <div className="nz-x-table-wrap rounded-none border-0">
            <table className="nz-x-table tabular-nums">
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
                    <tr key={event.id} className="nz-x-hover-surface">
                      <td className="px-5 py-4">
                        <span className={isSuccess ? "nz-x-pill green" : "nz-x-pill rose"}>{label}</span>
                      </td>
                      <td className="whitespace-nowrap px-4 py-4 nz-x-soft">{formatDateTimeAr(event.created_at)}</td>
                      <td dir="ltr" className="px-4 py-4 text-left font-mono text-xs tabular-nums nz-x-soft">{event.ip_address || "—"}</td>
                      <td className="px-5 py-4">
                        <span className="inline-flex items-center gap-2 nz-x-soft">
                          <DemoIcon name="globe" size={15} className="nz-x-muted" />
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
          <div className="nz-x-empty m-4">
            <p className="text-sm font-semibold">{auditResult.error ? "السجل غير متاح حاليًا." : "مفيش محاولات دخول مسجّلة لسه."}</p>
          </div>
        )}
      </section>
    </main>
  );
}
