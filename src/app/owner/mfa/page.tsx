import Link from "next/link";
import type { Metadata } from "next";
import MfaPanel from "@/components/owner/MfaPanel";
import { requireAdminScope } from "@/lib/auth";

export const metadata: Metadata = {
  title: "التحقق الإضافي",
};

export const dynamic = "force-dynamic";

/**
 * صفحة التحقق الإضافي لكل أدوار الإدارة: صفحة «الأمان والسجل»
 * بنطاق security.view (مالك/مدير عام)، لكن تسجيل عامل TOTP حق
 * كل إداري لحسابه هو، فمكانه هنا بنطاق dashboard.view المشترك.
 */
export default async function OwnerMfaPage() {
  await requireAdminScope("dashboard.view");
  return (
    <main className="space-y-4">
      <section>
        <Link href="/owner" className="nz-back-bar">رجوع للنظرة العامة</Link>
        <h1 className="title mt-2">التحقق الإضافي لحسابك</h1>
        <p className="mt-2 max-w-2xl text-sm leading-6 nz-x-muted">
          سجّل تطبيق مصادقة عشان دخول بوابة الإدارة يبقى بكلمة السر وكود
          معًا. اختياري، وبيخص حسابك أنت بس.
        </p>
      </section>
      <MfaPanel />
    </main>
  );
}
