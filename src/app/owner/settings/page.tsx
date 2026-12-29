import type { Metadata } from "next";
import DemoIcon from "@/components/owner/DemoIcon";
import Link from "next/link";
import { requireAdminScope } from "@/lib/auth";
import { ownerTimeout } from "@/lib/owner-center";
import { anyTable } from "@/lib/owner-ops";
import { createAdminClient } from "@/lib/supabase/server";
import { formatDateTimeAr, formatNumber } from "@/lib/utils";
import { OwnerCard, OwnerHead } from "../_demo";
import { OWNER_TABS, SectionTabs } from "@/components/owner/ui";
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
  { label: "أزرق كهربائي", className: "nz-x-bg-blue" },
  { label: "كحلي", className: "nz-x-bg-navy" },
  { label: "أخضر مزرق", className: "nz-x-bg-teal" },
  { label: "بنفسجي ناعم", className: "nz-x-bg-violet" },
  { label: "أزرق ملكي غامق", className: "nz-x-bg-blue-d" },
  { label: "أزرق فاتح", className: "nz-x-bg-blue-soft" },
  { label: "نجاح", className: "nz-x-bg-green" },
  { label: "تحذير", className: "nz-x-bg-amber" },
  { label: "خطر", className: "nz-x-bg-rose" },
  { label: "سطح", className: "nz-x-bg-surface border nz-x-line" },
  { label: "سطح مرتفع", className: "nz-x-bg-surface border nz-x-line" },
  { label: "حبر", className: "nz-ink-swatch" },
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
      <SectionTabs active="/owner/settings" items={[...OWNER_TABS.system]} />
      <OwnerHead title="إعدادات المنصة" sub="تحكم عام في التسجيل والدخول والإعلانات والصيانة." />
      <OwnerCard title="حساب المالك" icon="shield" className="nz-x-mb">
        <div className="nz-x-acct" style={{ marginTop: ".7rem" }}>
          <span className="nz-x-pill green">✓ بريد موثق</span>
          <span className="nz-x-pill blue">جلسة مالك ثابتة 90 يومًا منزلقة</span>
          <span className="nz-x-pill teal">تفعيل الاشتراك عبر واتساب — يدوي واعتماد من المالك</span>
        </div>
        <Link href="/owner/security" className="nz-x-btn sm" style={{ marginTop: ".9rem" }}>
          <DemoIcon name="lock" size={16} /> كلمة السر وأمان الدخول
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
            <div className="nz-x-alert error" role="alert">مقدرناش نقرا إعدادات المنصة دلوقتي.</div>
          ) : null}

          <section className="nz-x-card" aria-label="إعدادات المنصة">
            <PlatformSettingsForm
              initial={platformSettings}
              initialIdleMinutes={idleMinutes}
              canWrite={actor.role === "owner"}
            />
            {settings?.updated_at ? (
              <p className="text-xs nz-x-muted">آخر تحديث لصف الإعدادات: {formatDateTimeAr(settings.updated_at)}</p>
            ) : null}
          </section>

          <section className="nz-x-alert warning" role="alert" aria-label="تحذير التحقق متعدد العوامل">
            <DemoIcon name="shield" size={20} className="mt-1 shrink-0" />
            <span>
              <strong>التحقق الإضافي (MFA):</strong> علم <bdi>require_owner_mfa</bdi> حاليًا{" "}
              {settings?.require_owner_mfa ? "مفعّل" : "مش مفعّل"}.
              العلم لوحده ما بيقفلش دخول حد: الكود بيبقى مطلوبًا بس لمن
              سجّل عامل TOTP اختياريًا من صفحة «الأمان والسجل»، وده
              المكان اللي تفعّله منه فعليًا.
            </span>
          </section>
        </div>
      ) : null}

      {tab === "packages" ? (
        <div className="space-y-4">
          <p className="text-sm nz-x-muted">
            تشغيل وإيقاف الباقات مؤثر فعليًا: الباقة المقفولة بتختفي من صفحة الأسعار وبتترفض عند تنفيذ الفعل.
            نفس اللوحة موجودة أيضًا في صفحة الحسابات.
          </p>
          <PackagesPanel />
        </div>
      ) : null}

      {tab === "appearance" ? (
        <div className="space-y-4">
          <OwnerCard title="هوية المنصة الحالية">
            <p className="text-sm nz-x-muted">
              الألوان دي هي توكنز الديمو المعتمد نفسها (أزرق #1457e6 وكحلي وأخضر مزرق وبنفسجي، وأسطح وحبر بيتبدلوا مع الوضع الليلي). المعاينة للعرض بس —
              تغيير الهوية بيتم في الكود، ومفيش إعداد لون محفوظ في قاعدة البيانات نغيّره من هنا.
            </p>
            <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
              {SWATCHES.map((swatch) => (
                <li key={swatch.label} className="space-y-1">
                  <span className={`block h-14 rounded-xl ${swatch.className}`} aria-hidden="true" />
                  <span className="block text-xs font-bold nz-x-soft">{swatch.label}</span>
                </li>
              ))}
            </ul>
            <div className="flex flex-wrap gap-2" aria-label="معاينة عناصر">
              <span className="nz-x-btn sm">زر أساسي</span>
              <span className="nz-x-ghost">زر ثانوي</span>
              <span className="nz-x-pill blue">شارة</span>
              <span className="nz-x-pill green">نجاح</span>
              <span className="nz-x-pill amber">تحذير</span>
              <span className="nz-x-pill rose">خطر</span>
            </div>
          </OwnerCard>
          <OwnerCard title="الوضع النهاري / الليلي">
            <p className="text-sm nz-x-muted">
              بيتحفظ في كوكي على جهازك ({formatNumber(365)} يوم) وبيطبق على المنصة كلها في المتصفح ده.
            </p>
            <ThemeToggle variant="owner" />
          </OwnerCard>
        </div>
      ) : null}
    </main>
  );
}
