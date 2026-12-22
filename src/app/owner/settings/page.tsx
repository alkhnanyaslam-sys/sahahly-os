import type { Metadata } from "next";
import Link from "next/link";
import { ShieldAlert } from "lucide-react";
import { requireSuperAdmin } from "@/lib/auth";
import { ownerTimeout } from "@/lib/owner-center";
import { anyTable } from "@/lib/owner-ops";
import { createAdminClient } from "@/lib/supabase/server";
import { formatDateTimeAr, formatNumber } from "@/lib/utils";
import { PageHead } from "@/components/owner/ui";
import PackagesPanel from "@/components/owner/PackagesPanel";
import ThemeToggle from "@/components/ThemeToggle";
import { IdleTimeoutForm } from "./settings-client";

export const metadata: Metadata = { title: "الإعدادات" };
export const dynamic = "force-dynamic";

const TABS = [
  { key: "general", label: "عام" },
  { key: "packages", label: "الباقات" },
  { key: "appearance", label: "المظهر" },
] as const;

const SWATCHES = [
  { label: "الأساسي (سماوي)", className: "bg-sky-500" },
  { label: "أساسي غامق", className: "bg-sky-700" },
  { label: "أساسي فاتح", className: "bg-sky-100" },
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
  await requireSuperAdmin();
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

  return (
    <main className="mx-auto w-full max-w-7xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
      <PageHead
        title="الإعدادات"
        description="إعدادات مؤثرة فعليًا في الكود بس. أي عمود في قاعدة البيانات مش موصول بالكود مش هيتعرض كإعداد شكلي."
      />
      <nav aria-label="أقسام الإعدادات" className="flex flex-wrap gap-2">
        {TABS.map((item) => (
          <Link
            key={item.key}
            href={`/owner/settings?tab=${item.key}`}
            aria-current={tab === item.key ? "page" : undefined}
            className={tab === item.key ? "btn btn-primary" : "btn btn-secondary"}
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

          <section className="card space-y-4 p-5" aria-label="جلسة المالك">
            <h2 className="text-lg font-extrabold text-ink">جلسة بوابة المالك</h2>
            <IdleTimeoutForm initialMinutes={idleMinutes} />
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

          <section className="card space-y-2 p-5" aria-label="إعدادات غير موصولة">
            <h2 className="font-extrabold text-ink">إعدادات موجودة في القاعدة لكن مش موصولة بالكود</h2>
            <p className="text-sm leading-7 text-ink-soft">
              فحص الكود أثبت أن اسم المنصة والعملة ووضع الصيانة وتفعيل التسجيل وأيام التجربة الافتراضية
              (أعمدة في <bdi>platform_settings</bdi>) مفيش أي كود بيقراها حاليًا — الاسم والعملة وأيام التجربة
              ثابتة في الكود نفسه. عشان كده مش بنعرضها كحقول قابلة للتحرير: تغييرها مش هيغيّر أي حاجة في المنصة.
              لما تتوصل بالكود هتظهر هنا فورًا. الباقات على العكس موصولة فعلًا وموجودة في تبويب «الباقات».
            </p>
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
          <section className="card space-y-4 p-5" aria-label="معاينة الهوية">
            <h2 className="text-lg font-extrabold text-ink">هوية المنصة الحالية</h2>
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
              <span className="btn btn-primary">زر أساسي</span>
              <span className="btn btn-secondary">زر ثانوي</span>
              <span className="badge badge-sky">شارة</span>
              <span className="badge badge-success">نجاح</span>
              <span className="badge badge-warning">تحذير</span>
              <span className="badge badge-danger">خطر</span>
            </div>
          </section>
          <section className="card space-y-3 p-5" aria-label="الوضع الليلي">
            <h2 className="font-extrabold text-ink">الوضع النهاري / الليلي</h2>
            <p className="text-sm text-ink-muted">
              بيتحفظ في كوكي على جهازك ({formatNumber(365)} يوم) وبيطبق على المنصة كلها في المتصفح ده.
            </p>
            <ThemeToggle />
          </section>
        </div>
      ) : null}
    </main>
  );
}
