import { createAdminClient } from "@/lib/supabase/server";

/**
 * حدّ معدّل دائم في قاعدة البيانات (public.bump_rate_limit).
 * يعيد true إذا كان الطلب مسموحًا، وfalse إذا تجاوز الحد.
 * الفشل في العدّاد لا يمنع الطلب (نُسجّل ولا نُسقط)، لأن تعطّل العدّاد
 * لا يجب أن يمنع طالبًا من المذاكرة.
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
      ) => Promise<{ data: unknown; error: { message?: string } | null }>;
    };
    const { data, error } = await client.rpc("bump_rate_limit", {
      p_bucket: bucket,
      p_key: key,
      p_window_seconds: windowSeconds,
      p_max: max,
    });
    if (error) return true;
    return data !== false;
  } catch {
    return true;
  }
}

export function clientKey(request: Request): string {
  return request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
}
