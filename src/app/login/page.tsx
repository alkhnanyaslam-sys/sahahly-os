import Link from "next/link";
import { redirect } from "next/navigation";
import { getAuthContext } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import SignOutNotice from "./sign-out-notice";
import ThemeToggle from "@/components/ThemeToggle";
import AuthShell from "@/components/AuthShell";
import LoginForm from "./login-form";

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
      title="تسجيل الدخول"
      subtitle="ادخل بحساب المدرس عشان توصل للوحة التحكم."
      headerSlot={<ThemeToggle className="w-11 justify-center px-0" hideLabel />}
      footer={
        <>
          معندكش حساب؟{" "}
          <Link href="/signup" className="inline-flex min-h-11 items-center font-semibold text-primary-deep underline-offset-4 hover:underline">
            اعمل حساب مدرس
          </Link>
        </>
      }
    >
      {otherSessionEmail ? <SignOutNotice email={otherSessionEmail} /> : null}
      <LoginForm />
    </AuthShell>
  );
}
