import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import DemoLanding from "@/components/entry/DemoLanding";
import { siteConfig } from "@/config/site";
import { getPlatformSettings } from "@/lib/platform-settings";
import { getAuthContext } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { OWNER_SESSION_COOKIE, verifyOwnerSessionToken } from "@/lib/owner-session";

/**
 * مسار داخلي ديناميكي: الـ middleware بيحوّل له طلبات الرئيسية اللي
 * معاها كوكي جلسة بس، عشان الرئيسية نفسها تفضل ثابتة ومكاشة للزائر.
 * مسجل دخوله بيروح للوحته مباشرة: مالك ← /owner، مدرس/مساعد ←
 * /dashboard، طالب ← /student. جلسة مش متأكدة = اللاندنج بروابط الدخول.
 */
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  alternates: { canonical: "/" },
  robots: { index: false, follow: false },
};

function buildJsonLd(platformName: string) {
  return {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    name: platformName,
    alternateName: siteConfig.nameAr,
    applicationCategory: "EducationalApplication",
    operatingSystem: "Web",
    inLanguage: "ar-EG",
    description: siteConfig.description,
    url: siteConfig.url,
  };
}

const withTimeout = <T,>(p: Promise<T>, fallback: T, ms = 2500): Promise<T> =>
  Promise.race([
    p.catch(() => fallback),
    new Promise<T>((resolve) => setTimeout(() => resolve(fallback), ms)),
  ]);

export default async function HomeSessionPage() {
  const jar = await cookies();
  const hasSession = jar
    .getAll()
    .some((c) => c.name.startsWith("sb-") && c.name.includes("auth-token"));
  const ownerToken = jar.get(OWNER_SESSION_COOKIE)?.value;

  if (ownerToken) {
    const ownerUserId = await withTimeout(verifyOwnerSessionToken(ownerToken), null);
    if (ownerUserId) redirect("/owner");
  }

  if (hasSession) {
    const teacher = await withTimeout(getAuthContext(), null);
    if (teacher) redirect("/dashboard");
    const studentTarget = await withTimeout(
      (async () => {
        const supabase = await createClient();
        const {
          data: { user },
        } = await supabase.auth.getUser();
        if (!user || !user.email_confirmed_at) return null;
        const { data: profile } = await supabase
          .from("student_profiles")
          .select("user_id")
          .eq("user_id", user.id)
          .maybeSingle();
        if (profile) return "/student";
        return "/student/onboarding";
      })(),
      null
    );
    if (studentTarget) redirect(studentTarget);
    // جلسة مش متأكدة/الخادم بطيء: اللاندنج بيظهر بروابط الدخول،
    // ومفيش تحويل أعمى بناءً على كوكي بس.
  }

  const settings = await getPlatformSettings();

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(buildJsonLd(settings.platformName)) }}
      />
      <DemoLanding />
    </>
  );
}
