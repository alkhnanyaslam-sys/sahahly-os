import { z } from "zod";
import { createAdminClient, createClient } from "@/lib/supabase/server";
import { allowRequest } from "@/lib/rate-limit";
import { isMailQuotaExhausted, MAIL_QUOTA_MESSAGE } from "@/lib/mail-quota";
import {
  MAX_CODE_ATTEMPTS,
  canResend,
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
 * كود تحقق البريد بعد دخول Google — نفس آلية كود التسجيل الحالية
 * (6 أرقام، حالة في app_metadata، توكن موقّع)، بس بحالة منفصلة
 * `google_verify` لأن بريد Google بيبقى مؤكدًا من المزوّد أصلًا،
 * ومسار تأكيد التسجيل بيعدّي الحساب المؤكد من غير كود.
 *
 * - start: جلسة Google قائمة → يعلّم الحساب `google_pending` (بوابة
 *   التخطيط بترجّع الطالب لخطوة الكود قبل أي قسم) ويبعت الكود لبريده.
 * - confirm: كود صح → يمسح الانتظار ويختم `google_verified_at`.
 *
 * شرط خارجي صادق: مزوّد Google لازم يتفعّل في Supabase Auth
 * (Client ID/Secret وRedirect URL) من لوحة التحكم؛ الكود هنا ما
 * بيخترعش نجاح لو المزوّد مش مفعّل.
 */

const bodySchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("start") }),
  z.object({
    action: z.literal("confirm"),
    token: z.string().min(10).max(500),
    code: z.string().trim().regex(/^\d{6}$/, "الكود 6 أرقام."),
  }),
]);

function fail(message: string, status: number, code?: string) {
  return Response.json({ error: message, ...(code ? { code } : {}) }, { status });
}

export async function POST(request: Request) {
  const parsed = bodySchema.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) return fail("الطلب مش مظبوط. جرّب تاني.", 400);

  const ip =
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  if (!(await allowRequest("student-google-verify", ip, 10 * 60, 20))) {
    return fail("محاولات كثيرة. حاول لاحقًا.", 429);
  }

  const supabase = await createClient();
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();
  if (userError || !user) return fail("لازم تسجّل دخول الأول.", 401);

  const admin = createAdminClient();

  if (parsed.data.action === "start") {
    const hasGoogle = (user.identities ?? []).some(
      (identity) => identity.provider === "google"
    );
    if (!hasGoogle) {
      return fail(
        "الحساب ده مش مربوط بـGoogle. ادخل ببريدك وكلمة السر عادي.",
        400,
        "not_google"
      );
    }
    if (!user.email) return fail("حساب Google ده بلا بريد ظاهر.", 400);

    // نفس تهدئة وسقف إعادة الإرسال في مسار التسجيل: من غيرهم start
    // المتكرر بيبعت بريدًا بلا حدّ ويصفّر محاولات تخمين الكود كل مرة.
    const pending = readVerifyState({
      verify: (user.app_metadata as Record<string, unknown> | undefined)
        ?.google_verify,
    });
    if (!canResend(pending)) {
      return fail("استنى شوية قبل ما تطلب كود جديد.", 429);
    }
    if (!(await allowRequest("student-google-verify-start", user.id, 3600, 6))) {
      return fail("محاولات كثيرة. حاول لاحقًا.", 429);
    }

    const code = generateCode();
    const name =
      typeof user.user_metadata?.name === "string"
        ? user.user_metadata.name
        : typeof user.user_metadata?.full_name === "string"
          ? user.user_metadata.full_name
          : "طالب نظملي";
    try {
      await sendCodeMail(user.email, code, name);
    } catch (err) {
      if (isMailQuotaExhausted(err)) {
        return Response.json(
          { error: MAIL_QUOTA_MESSAGE, code: "MAIL_QUOTA_EXHAUSTED" },
          { status: 503 }
        );
      }
      return fail("مقدرناش نبعت كود التأكيد على بريدك. جرّب تاني بعد شوية.", 502);
    }

    const { error } = await admin.auth.admin.updateUserById(user.id, {
      app_metadata: {
        ...(user.app_metadata ?? {}),
        google_pending: true,
        google_verify: freshState(code, user.id),
      },
    });
    if (error) return fail("مقدرناش نحفظ كود التأكيد. جرّب تاني.", 500);

    return Response.json({
      ok: true,
      email: user.email,
      verify_token: signVerifyToken(user.id),
    });
  }

  // confirm
  const userId = readVerifyToken(parsed.data.token);
  if (!userId || userId !== user.id) {
    return fail("الصفحة دي انتهت صلاحيتها. سجّل دخول بـGoogle تاني.", 400);
  }
  // سقف ذرّي لكل حساب: عدّاد tries قراءة-ثم-كتابة وبيتلغي بالتوازي.
  if (!(await allowRequest("student-google-verify-account", user.id, 10 * 60, 12))) {
    return fail("محاولات كثيرة. حاول لاحقًا.", 429);
  }
  const state = readVerifyState({
    verify: (user.app_metadata as Record<string, unknown> | undefined)
      ?.google_verify,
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
