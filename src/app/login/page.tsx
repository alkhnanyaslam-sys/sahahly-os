import Link from "next/link";
import { redirect } from "next/navigation";
import { getAuthContext } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import SignOutNotice from "./sign-out-notice";
import { siteConfig } from "@/config/site";
import ThemeToggle from "@/components/ThemeToggle";
import BrandMark from "@/components/BrandMark";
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
    <main className="flex min-h-[calc(100vh-10rem)] items-center justify-center px-4 py-12">
      <div className="card w-full max-w-md p-6 sm:p-8">
        <div className="flex items-center justify-between gap-2">
          <Link href="/" className="flex items-center gap-2 text-sky-600">
            <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-sky-600 text-white">
              <BrandMark className="h-[22px] w-[22px]" />
            </span>
            <span dir="ltr" lang="en" className="font-latin text-xl font-bold">
              {siteConfig.name}
            </span>
          </Link>
          <ThemeToggle className="px-2" />
        </div>

        <h1 className="mt-6 text-center text-2xl font-bold text-ink">تسجيل الدخول</h1>
        <p className="mt-1 text-center text-sm text-ink-muted">
          ادخل بحساب المدرس أو المساعد للوصول إلى لوحة التحكم.
        </p>

        {otherSessionEmail ? <SignOutNotice email={otherSessionEmail} /> : null}

        <LoginForm />

        <p className="mt-6 text-center text-sm text-ink-muted">
          ليس لديك حساب؟{" "}
          <Link href="/signup" className="font-semibold text-sky-600 hover:text-sky-700">
            أنشئ حساب مدرس
          </Link>
        </p>
      </div>
    </main>
  );
}
