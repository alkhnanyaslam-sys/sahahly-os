import { createAdminClient } from "@/lib/supabase/server";
import {
  clientKeyFromHeaders,
  rateLimitFailureAllows,
} from "@/lib/rate-limit-policy";

/**
 * حدّ معدّل دائم في قاعدة البيانات (public.bump_rate_limit).
 * يعيد true إذا كان الطلب مسموحًا، وfalse إذا تجاوز الحد.
 * فشل العدّاد انتقائي (rate-limit-policy.ts): المسارات الحساسة
 * (دخول/كود تحقق/إثبات كلمة سر/بوابات بكود) fail-closed عشان عطل
 * العدّاد ما يفتحش تخمين بلا سقف، وغير الحساسة (مذاكرة/شات/توليد)
 * fail-open مقصودًا عشان العطل ما يقفلش المنصة على الطلاب.
 */
export async function allowRequest(
  bucket: string,
  key: string,
  windowSeconds: number,
  max: number
): Promise<boolean> {
  try {
    const admin = createAdminClient();
    // الدالة غير مذكورة في الأنواع المولّدة، فنستخدم نفس نمط owner-login في استدعاء RPC.
    const client = admin as unknown as {
      rpc: (
        fn: "bump_rate_limit",
        args: { p_bucket: string; p_key: string; p_window_seconds: number; p_max: number }
      ) => {
        abortSignal: (signal: AbortSignal) => Promise<{
          data: unknown;
          error: { message?: string } | null;
        }>;
      };
    };
    // مهلة ٣ ثوانٍ: العدّاد على قاعدة مشبعة مايعلّقش الطلب؛ عند المهلة
    // بيتحسم السماح/الرفض بسياسة الـ bucket (حساس = رفض).
    const { data, error } = await client
      .rpc("bump_rate_limit", {
        p_bucket: bucket,
        p_key: key,
        p_window_seconds: windowSeconds,
        p_max: max,
      })
      .abortSignal(AbortSignal.timeout(3000));
    if (error) return rateLimitFailureAllows(bucket);
    if (data === true) return true;
    if (data === false) return false;
    // قيمة غير متوقعة من العدّاد = فشل عدّاد، مش سماح ضمني.
    return rateLimitFailureAllows(bucket);
  } catch {
    return rateLimitFailureAllows(bucket);
  }
}

/**
 * مفتاح العميل لحدّ المعدّل: آخر قيمة موثقة في X-Forwarded-For
 * (Vercel بيضيف IP الحقيقي آخر السلسلة؛ الأولى قابلة للتزوير من
 * العميل). التفاصيل والتحقق في rate-limit-policy.ts.
 */
export function clientKey(request: Request): string {
  return clientKeyFromHeaders(request.headers);
}

/**
 * يرجّع محاولة اتخصمت من العدّاد. يُستدعى فقط لما التوليد نفسه يفشل،
 * فمفيش سبب إن فشل مزوّد ياخد من رصيد الطالب اليومي.
 *
 * حساب النافذة جوه الدالة في قاعدة البيانات، نفس معادلة bump_rate_limit بالحرف،
 * والتحديث جملة واحدة على الصف: مفيش مهمة تعويض بتشتغل بعدين وتخمّن.
 */
export async function refundRequest(
  bucket: string,
  key: string,
  windowSeconds: number
): Promise<boolean> {
  try {
    const admin = createAdminClient();
    const client = admin as unknown as {
      rpc: (
        fn: "refund_rate_limit",
        args: { p_bucket: string; p_key: string; p_window_seconds: number }
      ) => Promise<{ data: unknown; error: { message?: string } | null }>;
    };
    const { error } = await client.rpc("refund_rate_limit", {
      p_bucket: bucket,
      p_key: key,
      p_window_seconds: windowSeconds,
    });
    return !error;
  } catch {
    return false;
  }
}
