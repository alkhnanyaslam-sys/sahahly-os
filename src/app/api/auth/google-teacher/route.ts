import { z } from "zod";
import { createAdminClient, createClient } from "@/lib/supabase/server";
import { getPlatformSettings, REGISTRATION_CLOSED_MESSAGE } from "@/lib/platform-settings";
import { isMailQuotaExhausted, MAIL_QUOTA_MESSAGE } from "@/lib/mail-quota";
import { allowRequest } from "@/lib/rate-limit";
import { normalizeEgyptPhone, subjectLabel } from "@/lib/utils";
import {
  MAX_CODE_ATTEMPTS,
  codeMatches,
  freshState,
  generateCode,
  readVerifyState,
  readVerifyToken,
  sendCodeMail,
  signVerifyToken,
  stateExpired,
} from "@/lib/verification";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * دخول Google للمدرس بنفس آلية كود البريد الحالية (حالة
 * google_verify في app_metadata):
 * - start: جلسة Google + سجل مدرس قائم → كود تأكيد.
 * - complete: حساب Google جديد → إنشاء سجل المدرس (اسم/مادة/هاتف)
 *   بتجربة المنصة، وبعدها الكود. حساب طالب قائم بيترفض صراحة.
 * - confirm: كود صح → مسح الانتظار وختم google_verified_at.
 * مزوّد Google نفسه لازم يتفعّل في Supabase Auth؛ هنا مفيش نجاح وهمي.
 */
const bodySchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("start") }),
  z.object({
    action: z.literal("complete"),
    name: z.string().trim().min(2).max(80),
    subject: z.string().trim().min(2).max(80),
    phone: z.string().trim().min(8).max(20),
  }),
  z.object({
    action: z.literal("confirm"),
    token: z.string().min(10),
    code: z.string().trim().regex(/^\d{6}$/, "الكود 6 أرقام."),
  }),
]);

function fail(message: string, status: number, code?: string) {
  return Response.json({ error: message, ...(code ? { code } : {}) }, { status });
}

export async function POST(request: Request) {
  const ip =
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  if (!(await allowRequest("teacher-google-verify", ip, 10 * 60, 20))) {
    return fail("محاولات كثيرة. حاول لاحقًا.", 429);
  }

  const parsed = bodySchema.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) return fail("الطلب مش مظبوط. جرّب تاني.", 400);

  const supabase = await createClient();
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();
  if (userError || !user) return fail("لازم تسجّل دخول الأول.", 401);

  const hasGoogle = (user.identities ?? []).some(
    (identity) => identity.provider === "google"
  );
  if (!hasGoogle) {
    return fail("الحساب ده مش مربوط بـGoogle. ادخل ببريدك وكلمة السر عادي.", 400, "not_google");
  }
  if (!user.email) return fail("حساب Google ده بلا بريد ظاهر.", 400);

  const admin = createAdminClient();

  async function sendCode(name: string) {
    const code = generateCode();
    try {
      await sendCodeMail(user!.email!, code, name);
    } catch (err) {
      if (isMailQuotaExhausted(err)) {
        return fail(MAIL_QUOTA_MESSAGE, 503, "MAIL_QUOTA_EXHAUSTED");
      }
      return fail("مقدرناش نبعت كود التأكيد على بريدك. جرّب تاني بعد شوية.", 502);
    }
    const { error } = await admin.auth.admin.updateUserById(user!.id, {
      app_metadata: {
        ...(user!.app_metadata ?? {}),
        google_pending: true,
        google_verify: freshState(code, user!.id),
      },
    });
    if (error) return fail("مقدرناش نحفظ كود التأكيد. جرّب تاني.", 500);
    return Response.json({
      ok: true,
      email: user!.email,
      verify_token: signVerifyToken(user!.id),
    });
  }

  if (parsed.data.action === "start" || parsed.data.action === "complete") {
    const [{ data: teacher }, { data: studentProfile }] = await Promise.all([
      admin.from("teachers").select("id, name").eq("id", user.id).maybeSingle(),
      admin.from("student_profiles").select("user_id").eq("user_id", user.id).maybeSingle(),
    ]);
    if (studentProfile && !teacher) {
      return fail("ده حساب طالب، مش مدرس. ادخل من بوابة الطالب.", 409, "student_account");
    }
    if (teacher) {
      return sendCode(teacher.name ?? "أستاذنا");
    }
    if (parsed.data.action === "start") {
      const metaName =
        typeof user.user_metadata?.full_name === "string"
          ? user.user_metadata.full_name
          : typeof user.user_metadata?.name === "string"
            ? user.user_metadata.name
            : "";
      return Response.json({
        ok: true,
        needs_profile: true,
        email: user.email,
        name: metaName,
      });
    }
    // complete: إنشاء سجل المدرس لحساب Google الجديد.
    const settings = await getPlatformSettings();
    if (!settings.registrationEnabled) {
      return fail(REGISTRATION_CLOSED_MESSAGE, 403, "REGISTRATION_CLOSED");
    }
    const phone = normalizeEgyptPhone(parsed.data.phone);
    if (!phone) return fail("رقم الهاتف مش صح. اكتبه بالأرقام زي 01012345678.", 400);
    const { data: existingPhone } = await admin
      .from("teachers")
      .select("id")
      .eq("phone", phone)
      .maybeSingle();
    if (existingPhone) return fail("رقم الهاتف مسجّل بحساب آخر.", 409);
    const trialEndsAt = new Date(
      Date.now() + settings.trialDays * 24 * 60 * 60 * 1000
    ).toISOString();
    const { error: insertError } = await admin.from("teachers").insert({
      id: user.id,
      name: parsed.data.name,
      subject: subjectLabel(parsed.data.subject),
      phone,
      subscription_status: "trial",
      trial_ends_at: trialEndsAt,
    });
    if (insertError) return fail("مقدرناش نعمل سجل المدرس. جرّب تاني.", 500);
    return sendCode(parsed.data.name);
  }

  // confirm
  const userId = readVerifyToken(parsed.data.token);
  if (!userId || userId !== user.id) {
    return fail("الصفحة دي انتهت صلاحيتها. سجّل دخول بـGoogle تاني.", 400);
  }
  const state = readVerifyState({
    verify: (user.app_metadata as Record<string, unknown> | undefined)?.google_verify,
  });
  if (!state) return fail("مفيش كود منتظر للحساب ده. اطلب كود جديد.", 400);
  if (stateExpired(state)) return fail("الكود انتهت صلاحيته. اطلب كود جديد.", 400);
  if (state.tries >= MAX_CODE_ATTEMPTS) {
    return fail("محاولات كتير على الكود ده. اطلب كود جديد.", 429);
  }
  if (!codeMatches(parsed.data.code, user.id, state)) {
    await admin.auth.admin.updateUserById(user.id, {
      app_metadata: {
        ...(user.app_metadata ?? {}),
        google_verify: { ...state, tries: state.tries + 1 },
      },
    });
    const left = Math.max(MAX_CODE_ATTEMPTS - (state.tries + 1), 0);
    return fail(
      left > 0 ? `الكود مش مظبوط. فاضل ${left} محاولات.` : "محاولات كتير على الكود ده. اطلب كود جديد.",
      400
    );
  }
  const { error } = await admin.auth.admin.updateUserById(user.id, {
    app_metadata: {
      ...(user.app_metadata ?? {}),
      google_pending: false,
      google_verify: null,
      google_verified_at: new Date().toISOString(),
    },
  });
  if (error) return fail("مقدرناش نأكد الكود. جرّب تاني.", 500);
  return Response.json({ ok: true });
}
