import { createBrowserClient } from "@supabase/ssr";
import type { Database } from "@/types/database";

export function createClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!url || !anonKey) {
    throw new Error(
      "متغيرات Supabase غير مضبوطة: NEXT_PUBLIC_SUPABASE_URL و NEXT_PUBLIC_SUPABASE_ANON_KEY مطلوبة."
    );
  }

  // مهلة ١٥ ثانية لأي طلب مصادقة/قاعدة من المتصفح: من غيرها زر الدخول
  // أو التسجيل أو نسيت كلمة السر بيعلّق على loading لو Supabase مشبع.
  // الخطأ بيرجع للفورم فبيعرض رسالة إعادة محاولة بدل التعليق.
  return createBrowserClient<Database>(url, anonKey, {
    // كوكي الجلسة: Secure على HTTPS + SameSite=Lax (افتراضي المكتبة بلا Secure).
    // httpOnly غير ممكن هنا: عميل المتصفح يقرأ الجلسة من document.cookie.
    cookieOptions: {
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
    },
    global: {
      fetch: (input: RequestInfo | URL, init?: RequestInit) =>
        fetch(input, {
          ...init,
          signal: init?.signal
            ? AbortSignal.any([init.signal, AbortSignal.timeout(15_000)])
            : AbortSignal.timeout(15_000),
        }),
    },
  });
}
