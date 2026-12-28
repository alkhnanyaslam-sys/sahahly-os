import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import type { Database } from "@/types/database";

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`متغير البيئة ${name} غير مضبوط.`);
  }
  return value;
}

/**
 * مهلة افتراضية لكل طلب Supabase من السيرفر (إصلاح استقرار ٢٢ ديسمبر ٢٠٢٦).
 *
 * قبل كده الاستعلام اللي يعلّق على قاعدة مشبعة كان بيعلّق الصفحة لحد
 * مهلة المنصة (504)، ومهلات Promise.race في الصفحات كانت بتسبّب
 * الاستعلام شغال في الخلفية فالإشباع يزيد. دلوقتي كل طلب له إلغاء
 * فعلي: REST ٢٠ ثانية، Auth ١٠ ثوانٍ، Storage ٦٠ ثانية (رفع ملفات).
 * إشارة المستدعي (abortSignal) بتتدمج مع المهلة، والأقصر بيكسب.
 */
function timedFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  const limitMs = url.includes("/storage/v1/")
    ? 60_000
    : url.includes("/auth/v1/")
      ? 10_000
      : 20_000;
  const timeout = AbortSignal.timeout(limitMs);
  const signal = init?.signal ? AbortSignal.any([init.signal, timeout]) : timeout;
  return fetch(input, { ...init, signal });
}

/**
 * عميل Supabase للسيرفر يعمل بصلاحيات المستخدم المسجّل (يحترم سياسات RLS).
 * يُستخدم داخل Server Components و Route Handlers و Server Actions.
 */
export async function createClient() {
  const cookieStore = await cookies();

  return createServerClient<Database>(
    requireEnv("NEXT_PUBLIC_SUPABASE_URL"),
    requireEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY"),
    {
      global: { fetch: timedFetch },
      cookieOptions: {
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        path: "/",
      },
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(
          cookiesToSet: { name: string; value: string; options: CookieOptions }[]
        ) {
          try {
            cookiesToSet.forEach(({ name, value, options }) => {
              cookieStore.set(name, value, options);
            });
          } catch {
            // الاستدعاء من Server Component لا يسمح بتعديل الكوكيز؛
            // يتم تجديد الجلسة في middleware بدلًا من ذلك.
          }
        },
      },
    }
  );
}

/**
 * عميل Supabase بصلاحيات الخدمة (service role) — يتجاوز RLS.
 * للاستخدام داخل السيرفر فقط (مثل بوابة تسليم الطلاب وعمليات الذكاء الاصطناعي)،
 * ولا يجوز استيراده أبدًا في أي مكوّن يعمل في المتصفح.
 */
export function createAdminClient() {
  return createSupabaseClient<Database>(
    requireEnv("NEXT_PUBLIC_SUPABASE_URL"),
    requireEnv("SUPABASE_SERVICE_ROLE_KEY"),
    {
      global: { fetch: timedFetch },
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    }
  );
}
