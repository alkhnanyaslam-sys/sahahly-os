"use client";

import { useEffect } from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { normalizePromoCode, sanitizeSource } from "@/lib/growth";

/**
 * رابط إحالة المدرس (QR/واتساب): بيحفظ الكود والمصدر محليًا ويودّي
 * الطالب للتسجيل. الإسناد الفعلي بيتسجل على السيرفر عند إنشاء الحساب.
 */
export default function ReferralLandingPage() {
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
    <main className="mx-auto flex min-h-[50vh] max-w-md items-center justify-center px-4">
      <p className="text-sm text-ink-soft">بنجهّز حسابك…</p>
    </main>
  );
}
