import type { NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/middleware";

export async function middleware(request: NextRequest) {
  return updateSession(request);
}

export const config = {
  matcher: [
    /*
     * فحص الجلسة الكامل للمسارات المحمية بس (إصلاح 504 — ٢٢ ديسمبر ٢٠٢٦):
     * - /dashboard و/owner و/api/owner: حماية كاملة + قفل الاشتراك.
     * - /student ما عدا login/signup: فحص تأكيد البريد.
     * باقي المسارات بتمر على فحص وضع الصيانة بس: قراءة إعدادات واحدة
     * مكاشة 15 ثانية بمهلة قصيرة وفشل مفتوح، من غير أي استدعاء Auth،
     * فبطء قاعدة البيانات ما يعلّقش الصفحات العامة.
     */
    "/((?!_next/static|_next/image|favicon.ico|brand/|illustrations/|.*\\.(?:png|jpg|jpeg|gif|svg|ico|webp|avif|txt|xml|webmanifest|woff2?)$).*)",
  ],
};
