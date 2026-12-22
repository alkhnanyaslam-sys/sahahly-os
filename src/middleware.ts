import type { NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/middleware";

export async function middleware(request: NextRequest) {
  return updateSession(request);
}

export const config = {
  matcher: [
    /*
     * الـ middleware للمسارات المحمية بس (إصلاح 504 — ٢٢ ديسمبر ٢٠٢٦):
     * كان بيشتغل على كل الموقع وبيستدعي supabase.auth.getUser() في كل طلب،
     * فبطء قاعدة البيانات كان بيعلّق الرئيسية والصفحات العامة كلها لحد
     * MIDDLEWARE_INVOCATION_TIMEOUT. الصفحات العامة (الرئيسية، الدخول،
     * التسجيل) ما تحتاجش جلسة في الـ middleware؛ الصفحة نفسها بتتحقق
     * على السيرفر عند الحاجة.
     * - /dashboard و/owner و/api/owner: حماية كاملة + قفل الاشتراك.
     * - /student ما عدا login/signup: فحص تأكيد البريد.
     */
    "/dashboard/:path*",
    "/owner/:path*",
    "/api/owner/:path*",
    "/student",
    "/student/((?!login|signup).*)",
  ],
};
