import { z } from "zod";
import { createAdminClient, createClient } from "@/lib/supabase/server";
import { SECOND_LANGUAGE_CODES } from "@/lib/second-language-core";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * اختيار اللغة الثانية لطالب حالي مكتمل التأهيل وبلا لغة مسجلة
 * (ترحيل آمن: يُطلب منه عند أول دخول، جلسته وحسابه زي ما هما).
 * مرة واحدة بس: لو مسجلة أصلًا، مختلفة = 403 مقفولة، وتغييرها
 * للمالك فقط من لوحته — وتريجر هجرة 060 بيفرض نفس القفل في القاعدة.
 */

const bodySchema = z.object({
  second_language: z.enum(SECOND_LANGUAGE_CODES, {
    errorMap: () => ({
      message: "اختار لغتك الثانية (فرنساوي/ألماني/إيطالي/إسباني/صيني).",
    }),
  }),
  acknowledged: z.literal(true, {
    errorMap: () => ({
      message: "لازم تقرّ إن لغتك الثانية صحيحة قبل التأكيد.",
    }),
  }),
});

function fail(message: string, status: number, code?: string) {
  return Response.json({ error: message, ...(code ? { code } : {}) }, { status });
}

export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();
  if (authError || !user) return fail("لازم تسجّل دخول الأول.", 401);

  const parsed = bodySchema.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) {
    return fail(
      parsed.error.issues[0]?.message ?? "اختار لغتك الثانية الأول.",
      422
    );
  }

  const admin = createAdminClient();
  const { data: profile, error: readError } = await admin
    .from("student_profiles")
    .select("grade_id, second_language")
    .eq("user_id", user.id)
    .maybeSingle<{ grade_id: string | null; second_language: string | null }>();
  if (readError) return fail("مقدرناش نقرا ملفك دلوقتي. جرّب تاني.", 500);
  if (!profile) return fail("مفيش ملف طالب مربوط بحسابك. كلّم دعم نظملي.", 404);
  if (!profile.grade_id) {
    return fail("كمّل تأهيلك الأول (الصف والشعبة) وبعدين اختار لغتك الثانية.", 409, "profile_incomplete");
  }
  if (profile.second_language) {
    if (profile.second_language === parsed.data.second_language) {
      return Response.json({ ok: true, already_set: true });
    }
    return fail(
      "لغتك الثانية متسجلة ومش بتتغيّر من حسابك. لو فيها غلطة، تواصل مع دعم نظملي.",
      403,
      "onboarding_locked"
    );
  }

  // شرط الفراغ في التحديث نفسه: طلبان متزامنان ما يكتبوش فوق بعض.
  const { data: updated, error } = await admin
    .from("student_profiles")
    .update({ second_language: parsed.data.second_language } as never)
    .eq("user_id", user.id)
    .is("second_language" as never, null)
    .select("user_id");
  if (error) return fail("مقدرناش نحفظ لغتك الثانية. جرّب تاني.", 500);
  if (!updated || updated.length === 0) {
    return fail(
      "لغتك الثانية اتسجلت خلاص ومش بتتغيّر من حسابك. لو فيها غلطة، تواصل مع دعم نظملي.",
      403,
      "onboarding_locked"
    );
  }
  return Response.json({ ok: true, second_language: parsed.data.second_language });
}
