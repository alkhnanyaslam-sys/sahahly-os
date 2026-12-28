import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { publicMetadata } from "@/lib/seo";
import { getAuthContext } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import SignOutNotice from "./sign-out-notice";
import AuthShell from "@/components/AuthShell";
import LoginForm from "./login-form";

export const metadata: Metadata = publicMetadata({
  title: "دخول المدرس",
  description: "سجّل دخولك كمدرس أو سنتر على نظملي لإدارة مجموعاتك وحضورك وتقييماتك.",
  path: "/login",
  index: false,
});

export const dynamic = "force-dynamic";

/**
 * قرار "أنت مسجّل بالفعل" يُتخذ هنا على السيرفر، حيث تُتحقق الجلسة فعلًا،
 * وليس من مجرد وجود كوكي. الكوكي وحدها لا تُرسل أحدًا إلى اللوحة،
 * لأن جلسة منتهية أو حساب غير مدرس كانا يصنعان حلقة تحويل بين /login و/dashboard.
 */
export default async function LoginPage() {
  const context = await getAuthContext();
  if (context) redirect("/dashboard");

  // جلسة قائمة لكن صاحبها مش مدرس (طالب مثلًا): نعرض الفورم ومعه مخرج واضح.
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const otherSessionEmail = user?.email ?? null;

  return (
    <AuthShell
      audience="teacher"
      switchMode="login"
      showSteps={false}
      heroTitle={
        <h1>
          أهلًا بعودتك يا <span className="hl">أستاذنا</span>
        </h1>
      }
      heroText="ادخل بحساب المدرس عشان توصل للوحة التحكم — جلستك محفوظة على جهازك."
      bubble="أهلًا يا أستاذنا! مجموعاتك وحضور اليوم مستنيينك."
    >
      {otherSessionEmail ? <SignOutNotice email={otherSessionEmail} /> : null}
      <LoginForm />
    </AuthShell>
  );
}
