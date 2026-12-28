import { NextResponse, type NextRequest } from "next/server";
import { getPlatformAdmin } from "@/lib/auth";
import { auditOwnerAction } from "@/lib/owner-center";
import { allowRequest } from "@/lib/rate-limit";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const HEADERS = {
  "Cache-Control": "no-store, max-age=0",
  "X-Robots-Tag": "noindex, nofollow",
};

function fail(message: string, status = 400) {
  return NextResponse.json({ error: message }, { status, headers: HEADERS });
}

function sameOrigin(request: NextRequest): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  try {
    return new URL(origin).origin === new URL(request.url).origin;
  } catch {
    return false;
  }
}

/**
 * إدارة عامل TOTP الخاص بصاحب جلسة الإدارة نفسه — اختياري تمامًا:
 * التسجيل من صفحة الأمان، وبعد توثيقه بيبقى مطلوبًا في كل دخول
 * بوابة. محدش يقدر يسجّل أو يشيل عامل لغيره: العميل بيشتغل بجلسة
 * المستخدم نفسه، وSupabase بيربط العامل بصاحب الجلسة.
 */
export async function GET() {
  const actor = await getPlatformAdmin();
  if (!actor) return fail("غير مصرح بتنفيذ هذا الإجراء.", 403);
  const supabase = await createClient();
  const { data, error } = await supabase.auth.mfa.listFactors();
  if (error) return fail("مقدرناش نقرا حالة التحقق الإضافي.", 500);
  const verified = (data?.totp ?? []).filter((f) => f.status === "verified");
  const { data: aal } =
    await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  return NextResponse.json(
    {
      enrolled: verified.length > 0,
      factors: verified.map((f) => ({
        id: f.id,
        friendly_name: f.friendly_name ?? null,
        created_at: f.created_at,
      })),
      current_level: aal?.currentLevel ?? null,
    },
    { headers: HEADERS }
  );
}

export async function POST(request: NextRequest) {
  if (!sameOrigin(request)) return fail("الطلب ده مش مسموح من هنا.", 403);
  const actor = await getPlatformAdmin();
  if (!actor) return fail("غير مصرح بتنفيذ هذا الإجراء.", 403);
  if (!(await allowRequest("owner-mfa-manage", actor.userId, 900, 20))) {
    return fail("محاولات كتير. جرّب بعد شوية.", 429);
  }

  const body = (await request.json().catch(() => null)) as {
    action?: unknown;
    factor_id?: unknown;
    code?: unknown;
  } | null;
  const action = typeof body?.action === "string" ? body.action : "";
  const supabase = await createClient();

  if (action === "enroll") {
    // عوامل غير موثقة قديمة من محاولات سابقة بتتشال الأول عشان ما
    // تتراكمش، والموثق ما بيتمسش هنا.
    const { data: existing } = await supabase.auth.mfa.listFactors();
    for (const factor of existing?.all ?? []) {
      if (factor.status !== "verified") {
        await supabase.auth.mfa.unenroll({ factorId: factor.id });
      }
    }
    const { data, error } = await supabase.auth.mfa.enroll({
      factorType: "totp",
      friendlyName: "نظملي",
    });
    if (error || !data) {
      return fail("مقدرناش نبدأ تسجيل التحقق الإضافي. جرّب تاني.", 500);
    }
    return NextResponse.json(
      {
        factor_id: data.id,
        qr_code: data.totp.qr_code,
        secret: data.totp.secret,
        uri: data.totp.uri,
      },
      { headers: HEADERS }
    );
  }

  if (action === "verify") {
    const factorId = typeof body?.factor_id === "string" ? body.factor_id : "";
    const code = typeof body?.code === "string" ? body.code.trim() : "";
    if (!factorId || !/^\d{6}$/.test(code)) return fail("الكود مش مظبوط.");
    const { data: challenge, error: challengeError } =
      await supabase.auth.mfa.challenge({ factorId });
    if (challengeError || !challenge) return fail("الكود مش مظبوط.");
    const { error } = await supabase.auth.mfa.verify({
      factorId,
      challengeId: challenge.id,
      code,
    });
    if (error) return fail("الكود مش صح. جرّب الكود الحالي من التطبيق.");
    await auditOwnerAction({
      action: "owner.mfa.enrolled",
      entityType: "platform_admin",
      entityId: actor.userId,
      details: { role: actor.role },
    });
    return NextResponse.json({ ok: true, enrolled: true }, { headers: HEADERS });
  }

  if (action === "unenroll") {
    const factorId = typeof body?.factor_id === "string" ? body.factor_id : "";
    if (!factorId) return fail("الطلب مش مظبوط.");
    // جلسة الإدارة الحالية aal2 أصلًا لو فيه عامل موثق (getPlatformAdmin
    // بيرفض aal1)، وSupabase نفسه بيشترط aal2 لإلغاء عامل موثق.
    const { error } = await supabase.auth.mfa.unenroll({ factorId });
    if (error) return fail("مقدرناش نشيل التحقق الإضافي. جرّب تاني.", 500);
    await auditOwnerAction({
      action: "owner.mfa.unenrolled",
      entityType: "platform_admin",
      entityId: actor.userId,
      details: { role: actor.role },
    });
    return NextResponse.json({ ok: true, enrolled: false }, { headers: HEADERS });
  }

  return fail("الطلب مش مظبوط.");
}
