import type { Metadata } from "next";
import Link from "next/link";
import { Lock, ShieldAlert, ShieldCheck } from "lucide-react";
import { requireAdminScope } from "@/lib/auth";
import { ownerTimeout } from "@/lib/owner-center";
import { anyTable } from "@/lib/owner-ops";
import { createAdminClient } from "@/lib/supabase/server";
import { formatDateTimeAr, formatNumber } from "@/lib/utils";
import { OwnerCard, OwnerHead } from "../_demo";
import PackagesPanel from "@/components/owner/PackagesPanel";
import ThemeToggle from "@/components/ThemeToggle";
import { PlatformSettingsForm } from "./settings-client";
import { getPlatformSettings } from "@/lib/platform-settings";

export const metadata: Metadata = { title: "الإعدادات" };
export const dynamic = "force-dynamic";

const TABS = [
  { key: "general", label: "عام" },
  { key: "packages", label: "الباقات" },
  { key: "appearance", label: "المظهر" },
] as const;

const SWATCHES = [
  { label: "أزرق كهربائي", className: "bg-brand" },
  { label: "كحلي", className: "bg-navy" },
  { label: "أخضر مزرق", className: "bg-brand-teal" },
  { label: "بنفسجي ناعم", className: "bg-brand-violet" },
  { label: "أزرق ملكي غامق", className: "bg-brand-deep" },
  { label: "أزرق فاتح", className: "bg-brand-soft dark:bg-blue-900" },
  { label: "نجاح", className: "bg-success-600" },
  { label: "تحذير", className: "bg-warning-600" },
  { label: "خطر", className: "bg-danger-600" },
  { label: "سطح", className: "bg-surface border border-line" },
  { label: "سطح مرتفع", className: "bg-surface-raised border border-line" },
  { label: "حبر", className: "bg-ink" },
] as const;

export default async function OwnerSettingsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const actor = await requireAdminScope("settings.view");
  const params = await searchParams;
  const tab = TABS.some((item) => item.key === params.tab) ? (params.tab as string) : "general";

  const admin = createAdminClient();
  // أعمدة آمنة صريحة فقط — أعمدة الأسرار في platform_settings لا تُقرأ أبدًا.
  const { data, error } = await anyTable(admin, "platform_settings")
    .select("require_owner_mfa, owner_idle_timeout_seconds, updated_at")
    .eq("id", 1)
    .abortSignal(ownerTimeout())
    .maybeSingle();
  const settings = data as {
    require_owner_mfa?: boolean;
    owner_idle_timeout_seconds?: number;
    updated_at?: string;
  } | null;
  const idleMinutes = Math.round((settings?.owner_idle_timeout_seconds ?? 43200) / 60);
  const platformSettings = await getPlatformSettings();

  return (
    <main className="space-y-4">
      <OwnerHead title="إعدادات المنصة" sub="تحكم عام في التسجيل والدخول والإعلانات والصيانة." />
      <OwnerCard title="حساب المالك" icon={ShieldCheck} className="nz-x-mb">
        <div className="nz-x-acct" style={{ marginTop: ".7rem" }}>
          <span className="nz-x-pill green">✓ بريد موثق</span>
          <span className="nz-x-pill blue">جلسة مالك ثابتة 90 يومًا منزلقة</span>
          <span className="nz-x-pill teal">تفعيل الاشتراك عبر واتساب — يدوي واعتماد من المالك</span>
        </div>
        <Link href="/owner/security" className="nz-x-btn sm" style={{ marginTop: ".9rem" }}>
          <Lock size={16} aria-hidden /> كلمة السر وأمان الدخول
        </Link>
      </OwnerCard>
      <nav aria-label="أقسام الإعدادات" className="nz-x-quick">
        {TABS.map((item) => (
          <Link
            key={item.key}
            href={`/owner/settings?tab=${item.key}`}
            aria-current={tab === item.key ? "page" : undefined}
            className={tab === item.key ? "nz-x-btn sm" : "nz-x-ghost"}
          >
            {item.label}
          </Link>
        ))}
      </nav>

      {tab === "general" ? (
        <div className="space-y-4">
          {error ? (
            <div className="alert alert-error" role="alert">مقدرناش نقرا إعدادات المنصة دلوقتي.</div>
          ) : null}

          <section className="nz-x-card" aria-label="إعدادات المنصة">
            <PlatformSettingsForm
              initial={platformSettings}
              initialIdleMinutes={idleMinutes}
              canWrite={actor.role === "owner"}
            />
            {settings?.updated_at ? (
              <p className="text-xs text-ink-muted">آخر تحديث لصف الإعدادات: {formatDateTimeAr(settings.updated_at)}</p>
            ) : null}
          </section>

          <section className="alert alert-warning" role="alert" aria-label="تحذير التحقق متعدد العوامل">
            <ShieldAlert size={20} aria-hidden="true" className="mt-1 shrink-0" />
            <span>
              <strong>تحذير MFA:</strong> علم <bdi>require_owner_mfa</bdi> حاليًا{" "}
              {settings?.require_owner_mfa ? "مفعّل — ودخول المالك مقفول لحد ما خطوة التحقق الإضافية تتنفذ" : "مش مفعّل"}.
              تفعيله من قاعدة البيانات بيقفل دخول المالك فورًا لأن خطوة التحقق الإضافية لسه مش منفذة في الكود،
              فمش بنعرض زرار لتفعيله هنا. الحالة دي للعرض والتحذير بس.
            </span>
          </section>
        </div>
      ) : null}

      {tab === "packages" ? (
        <div className="space-y-4">
          <p className="text-sm text-ink-muted">
            تشغيل وإيقاف الباقات مؤثر فعليًا: الباقة المقفولة بتختفي من صفحة الأسعار وبتترفض عند تنفيذ الفعل.
            نفس اللوحة موجودة أيضًا في صفحة الحسابات.
          </p>
          <PackagesPanel />
        </div>
      ) : null}

      {tab === "appearance" ? (
        <div className="space-y-4">
          <OwnerCard title="هوية المنصة الحالية">
            <p className="text-sm text-ink-muted">
              الألوان دي من توكنز التصميم الحالية (sky + أسطح وحبر بيتبدلوا مع الوضع الليلي). المعاينة للعرض بس —
              تغيير الهوية بيتم في الكود، ومفيش إعداد لون محفوظ في قاعدة البيانات نغيّره من هنا.
            </p>
            <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
              {SWATCHES.map((swatch) => (
                <li key={swatch.label} className="space-y-1">
                  <span className={`block h-14 rounded-xl ${swatch.className}`} aria-hidden="true" />
                  <span className="block text-xs font-bold text-ink-soft">{swatch.label}</span>
                </li>
              ))}
            </ul>
            <div className="flex flex-wrap gap-2" aria-label="معاينة عناصر">
              <span className="nz-x-btn sm">زر أساسي</span>
              <span className="nz-x-ghost">زر ثانوي</span>
              <span className="badge border-blue-200 bg-brand-soft text-brand-deep dark:border-blue-900 dark:bg-blue-950 dark:text-blue-200">شارة</span>
              <span className="badge badge-success">نجاح</span>
              <span className="badge badge-warning">تحذير</span>
              <span className="badge badge-danger">خطر</span>
            </div>
          </OwnerCard>
          <OwnerCard title="الوضع النهاري / الليلي">
            <p className="text-sm text-ink-muted">
              بيتحفظ في كوكي على جهازك ({formatNumber(365)} يوم) وبيطبق على المنصة كلها في المتصفح ده.
            </p>
            <ThemeToggle />
          </OwnerCard>
        </div>
      ) : null}
    </main>
  );
}
