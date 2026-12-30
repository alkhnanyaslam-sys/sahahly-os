"use client";

import { Suspense, useEffect } from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { normalizePromoCode, sanitizeSource } from "@/lib/growth";
import BrandMark from "@/components/BrandMark";

/**
 * رابط إحالة المدرس (QR/واتساب): بيحفظ الكود والمصدر محليًا ويودّي
 * الطالب للتسجيل. الإسناد الفعلي بيتسجل على السيرفر عند إنشاء الحساب.
 */
function ReferralLandingInner() {
  const params = useParams<{ code: string }>();
  const search = useSearchParams();
  const router = useRouter();

  useEffect(() => {
    const code = normalizePromoCode(decodeURIComponent(params.code ?? ""));
    try {
      if (code) window.localStorage.setItem("nz_ref", code);
      window.localStorage.setItem(
        "nz_source",
        sanitizeSource(search.get("utm_source") ?? (code ? "teacher_promo" : "direct"))
      );
      const campaign = search.get("utm_campaign");
      if (campaign) window.localStorage.setItem("nz_campaign", campaign.slice(0, 80));
    } catch {
      // تخزين مقفول: الكود بيعدي في الرابط نفسه.
    }
    router.replace(code ? `/student/signup?ref=${encodeURIComponent(code)}` : "/student/signup");
  }, [params.code, router, search]);

  return (
    <main className="mx-auto flex min-h-[60vh] max-w-md flex-col items-center justify-center gap-4 px-4 text-center">
      <BrandMark className="h-14 w-14 shrink-0" />
      <p className="text-base font-extrabold text-ink">بنجهّز حسابك في نظملي…</p>
      <span className="spinner" role="status" aria-label="جارٍ التحويل" />
    </main>
  );
}

export default function ReferralLandingPage() {
  return (
    <Suspense
      fallback={
        <main className="mx-auto flex min-h-[60vh] max-w-md flex-col items-center justify-center gap-4 px-4 text-center" aria-busy="true" aria-live="polite">
          <BrandMark className="h-14 w-14 shrink-0" />
          <p className="text-base font-extrabold text-ink">بنجهّز حسابك في نظملي…</p>
          <span className="spinner" role="status" aria-label="جارٍ التحويل" />
        </main>
      }
    >
      <ReferralLandingInner />
    </Suspense>
  );
}
