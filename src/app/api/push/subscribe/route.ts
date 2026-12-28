import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/server";
import { currentUserRole } from "@/lib/current-role";
import { vapidPublicKey } from "@/lib/web-push";
import { isSameOrigin } from "@/lib/owner-center";
import { firstZodError } from "@/lib/validation";
import { allowRequest } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * اشتراك إشعارات الويب — بموافقة صريحة من المستخدم فقط.
 * GET: هل الخدمة مهيأة؟ + المفتاح العام + تفضيلات هذا الجهاز.
 * POST: حفظ اشتراك جهاز (endpoint فريد؛ إعادة الاشتراك تحدّثه).
 * PATCH: تفضيلات الفئات. DELETE: إلغاء اشتراك هذا الجهاز.
 * الجدول خادمي فقط (RLS بلا سياسات) وكل عملية مقيدة بمستخدم الجلسة.
 */

const prefsSchema = z.object({
  notify_result: z.boolean().optional(),
  notify_homework: z.boolean().optional(),
  notify_announcement: z.boolean().optional(),
});

const subscribeSchema = z.object({
  endpoint: z
    .string()
    .url()
    .max(2048)
    .refine((value) => value.startsWith("https://"), "رابط الاشتراك غير صالح."),
  keys: z.object({
    p256dh: z.string().min(80).max(200),
    auth: z.string().min(16).max(100),
  }),
  prefs: prefsSchema.optional(),
});

const endpointSchema = z.object({ endpoint: z.string().url().max(2048) });

function json(body: unknown, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

async function guard(request?: Request) {
  if (request && !isSameOrigin(request)) {
    return { error: json({ error: "الطلب ده مش مسموح من هنا." }, 403), user: null };
  }
  const user = await currentUserRole();
  if (!user) return { error: json({ error: "لازم تسجّل دخول الأول." }, 401), user: null };
  return { error: null, user };
}

export async function GET(request: Request) {
  const { error, user } = await guard();
  if (error || !user) return error;
  const publicKey = await vapidPublicKey();
  // الـ endpoint في هيدر مش query: الروابط بتتلوّج وهو قدرة وصول للجهاز.
  const endpoint = request.headers.get("x-push-endpoint");
  let prefs: Record<string, boolean> | null = null;
  if (endpoint) {
    const admin = createAdminClient();
    // eslint-disable-next-line
    const { data } = await (admin as any)
      .from("push_subscriptions")
      .select("notify_result, notify_homework, notify_announcement")
      .eq("endpoint", endpoint)
      .eq("user_id", user.userId)
      .abortSignal(AbortSignal.timeout(5000))
      .maybeSingle();
    prefs = data ?? null;
  }
  return json({ configured: Boolean(publicKey), publicKey, subscribed: Boolean(prefs), prefs });
}

export async function POST(request: Request) {
  const { error, user } = await guard(request);
  if (error || !user) return error;
  if (!(await allowRequest("push-subscribe", user.userId, 3600, 30))) {
    return json({ error: "محاولات كتير. استنى شوية وجرّب تاني." }, 429);
  }
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json({ error: "الطلب مش مظبوط. جرّب تاني." }, 400);
  }
  const parsed = subscribeSchema.safeParse(body);
  if (!parsed.success) return json({ error: firstZodError(parsed.error) }, 400);
  if (!(await vapidPublicKey())) {
    return json({ error: "إشعارات الويب لسه مش مهيأة على المنصة." }, 503);
  }
  const admin = createAdminClient();
  // نفس الجهاز بحساب تاني (مشاركة جهاز) مفاتيحه هي هي فبينتقل له؛
  // لكن endpoint معروف لغير صاحبه بمفاتيح مختلفة = محاولة خطف/تعطيل
  // اشتراك غيره، فتترفض بدل ما تكتب فوقه.
  // eslint-disable-next-line
  const { data: existingRow } = await (admin as any)
    .from("push_subscriptions")
    .select("user_id, p256dh, auth")
    .eq("endpoint", parsed.data.endpoint)
    .abortSignal(AbortSignal.timeout(5000))
    .maybeSingle();
  if (
    existingRow &&
    existingRow.user_id !== user.userId &&
    (existingRow.p256dh !== parsed.data.keys.p256dh ||
      existingRow.auth !== parsed.data.keys.auth)
  ) {
    return json({ error: "الاشتراك ده مربوط بجهاز تاني." }, 409);
  }
  // eslint-disable-next-line
  const { error: upsertError } = await (admin as any).from("push_subscriptions").upsert(
    {
      user_id: user.userId,
      role: user.role,
      endpoint: parsed.data.endpoint,
      p256dh: parsed.data.keys.p256dh,
      auth: parsed.data.keys.auth,
      // لا نخزن User-Agent كاملًا — لا حاجة له للإرسال.
      user_agent: null,
      notify_result: parsed.data.prefs?.notify_result ?? true,
      notify_homework: parsed.data.prefs?.notify_homework ?? true,
      notify_announcement: parsed.data.prefs?.notify_announcement ?? true,
      last_seen_at: new Date().toISOString(),
    },
    { onConflict: "endpoint" }
  );
  if (upsertError) {
    return json(
      { error: "مقدرناش نحفظ الاشتراك. لو استمرت، هجرة 069 لسه ما اتطبقتش." },
      503
    );
  }
  return json({ ok: true }, 201);
}

export async function PATCH(request: Request) {
  const { error, user } = await guard(request);
  if (error || !user) return error;
  if (!(await allowRequest("push-prefs", user.userId, 3600, 60))) {
    return json({ error: "محاولات كتير. استنى شوية وجرّب تاني." }, 429);
  }
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json({ error: "الطلب مش مظبوط. جرّب تاني." }, 400);
  }
  const parsed = endpointSchema.extend({ prefs: prefsSchema }).safeParse(body);
  if (!parsed.success) return json({ error: firstZodError(parsed.error) }, 400);
  const admin = createAdminClient();
  // eslint-disable-next-line
  const { data, error: updateError } = await (admin as any)
    .from("push_subscriptions")
    .update({ ...parsed.data.prefs, last_seen_at: new Date().toISOString() })
    .eq("endpoint", parsed.data.endpoint)
    .eq("user_id", user.userId)
    .select("endpoint")
    .maybeSingle();
  if (updateError) return json({ error: "مقدرناش نحفظ التفضيلات." }, 503);
  if (!data) return json({ error: "الاشتراك مش موجود على الجهاز ده." }, 404);
  return json({ ok: true });
}

export async function DELETE(request: Request) {
  const { error, user } = await guard(request);
  if (error || !user) return error;
  if (!(await allowRequest("push-unsubscribe", user.userId, 3600, 30))) {
    return json({ error: "محاولات كتير. استنى شوية وجرّب تاني." }, 429);
  }
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json({ error: "الطلب مش مظبوط. جرّب تاني." }, 400);
  }
  const parsed = endpointSchema.safeParse(body);
  if (!parsed.success) return json({ error: firstZodError(parsed.error) }, 400);
  const admin = createAdminClient();
  // eslint-disable-next-line
  const { error: deleteError } = await (admin as any)
    .from("push_subscriptions")
    .delete()
    .eq("endpoint", parsed.data.endpoint)
    .eq("user_id", user.userId);
  if (deleteError) return json({ error: "مقدرناش نلغي الاشتراك." }, 503);
  return json({ ok: true });
}
