import { createAdminClient } from "@/lib/supabase/server";
import { getPlatformSettings, REGISTRATION_CLOSED_MESSAGE } from "@/lib/platform-settings";
import { isMailQuotaExhausted, MAIL_QUOTA_MESSAGE } from "@/lib/mail-quota";
import { firstZodError, signupSchema } from "@/lib/validation";
import { normalizeEgyptPhone } from "@/lib/utils";
import { allowRequest } from "@/lib/rate-limit";
import {
  freshState,
  generateCode,
  sendCodeMail,
  signVerifyToken,
  verificationEnabled,
} from "@/lib/verification";

export const runtime = "nodejs";

// أيام التجربة وإغلاق التسجيل من إعدادات المنصة (الافتراضي 7 أيام وتسجيل مفتوح).

/**
 * إنشاء حساب مدرس جديد:
 * 1) ينشئ مستخدم Supabase Auth (بريد مؤكد مسبقًا ليتمكن من الدخول فورًا).
 * 2) ينشئ سجل المدرس بنفس معرّف المستخدم وبحالة اشتراك تجريبية (trial).
 * إذا فشلت الخطوة 2 يُحذف المستخدم حتى لا يبقى حساب بلا سجل مدرس.
 */
function sameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  try {
    return new URL(origin).origin === new URL(request.url).origin;
  } catch {
    return false;
  }
}

export async function POST(request: Request) {
  // نفس بوابة تسجيل الطالب: مصدر واحد + حدّ معدل. من غيرهم أي سكربت
  // يقدر يصنع حسابات مدرسين ويستنزف حصة بريد أكواد التأكيد على عناوين
  // غيره، فيتقفل التسجيل الشرعي على الكل.
  if (!sameOrigin(request)) {
    return Response.json({ error: "الطلب ده مش مسموح من هنا." }, { status: 403 });
  }
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "الطلب مش مظبوط. جرّب تاني." }, { status: 400 });
  }

  const parsed = signupSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json({ error: firstZodError(parsed.error) }, { status: 400 });
  }

  const settings = await getPlatformSettings();
  if (!settings.registrationEnabled) {
    return Response.json(
      { error: REGISTRATION_CLOSED_MESSAGE, code: "REGISTRATION_CLOSED" },
      { status: 403 }
    );
  }

  const { name, subject, phone, email, password } = parsed.data;

  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  if (
    !(await allowRequest("teacher-signup", ip, 10 * 60, 5)) ||
    !(await allowRequest("teacher-signup-email", email, 3600, 5))
  ) {
    return Response.json({ error: "محاولات كثيرة. حاول لاحقًا." }, { status: 429 });
  }

  // المادة والهاتف اختياريين في خطوة إنشاء الحساب الأولى (الديمو)
  // وبيتكملوا في خطوة الجاهزية. لو وصلوا كاملين (توافق قديم)
  // سجل المدرس بيتنشأ فورًا زي قبل كده.
  const profileComplete = Boolean(subject && phone);
  const normalizedPhone = phone ? normalizeEgyptPhone(phone) : null;
  if (phone && !normalizedPhone) {
    return Response.json({ error: "رقم الهاتف مش صح. اكتبه بالأرقام زي 01012345678." }, { status: 400 });
  }

  const admin = createAdminClient();

  if (normalizedPhone) {
    const { data: existingPhone } = await admin
      .from("teachers")
      .select("id")
      .eq("phone", normalizedPhone)
      .maybeSingle();

    if (existingPhone) {
      return Response.json(
        { error: "رقم الهاتف مسجّل بحساب آخر." },
        { status: 409 }
      );
    }
  }

  const needsVerification = verificationEnabled();

  const { data: created, error: createError } = await admin.auth.admin.createUser({
    email,
    password,
    // لو التحقق بالبريد شغال، الحساب يفضل غير مؤكد لحد ما يدخل الكود.
    email_confirm: !needsVerification,
    user_metadata: { name, role: "teacher" },
  });

  if (createError || !created.user) {
    const message = createError?.message?.toLowerCase() ?? "";
    if (message.includes("already") || message.includes("registered")) {
      return Response.json(
        { error: "البريد ده متسجل قبل كده. ادخل بحسابك أو جرّب بريد تاني." },
        { status: 409 }
      );
    }
    return Response.json(
      { error: "مقدرناش نعمل الحساب. جرّب تاني." },
      { status: 500 }
    );
  }

  // نهاية التجربة تُحسب على السيرفر وتُحفظ، لا تُشتق من created_at عند القراءة.
  // المجانية دائمة بحدودها وتتفعّل مرة واحدة عند إنشاء الحساب: لا تاريخ انتهاء.

  if (profileComplete) {
    const { error: insertError } = await admin.from("teachers").insert({
      id: created.user.id,
      name,
      subject: subject as string,
      phone: normalizedPhone as string,
      subscription_status: "trial",
      trial_ends_at: null,
    });

    if (insertError) {
      await admin.auth.admin.deleteUser(created.user.id);
      return Response.json(
        { error: "مقدرناش نعمل سجل المدرس. جرّب تاني." },
        { status: 500 }
      );
    }
  }

  if (!needsVerification) {
    return Response.json(
      { ok: true, needs_profile: !profileComplete },
      { status: 201 }
    );
  }

  const code = generateCode();
  try {
    await sendCodeMail(email, code, name);
  } catch (err) {
    await admin.auth.admin.deleteUser(created.user.id);
    // الحسابين خلصوا: رسالة مفهومة بدل ٥٠٠ أو صفحة خطأ. الحساب اتحذف،
    // فإسلام يقدر يسجل تاني بكرة بنفس البريد.
    if (isMailQuotaExhausted(err)) {
      return Response.json(
        { error: MAIL_QUOTA_MESSAGE, code: "MAIL_QUOTA_EXHAUSTED" },
        { status: 503 }
      );
    }
    return Response.json(
      { error: "مقدرناش نبعت كود التأكيد على البريد ده. جرّب تاني بعد شوية." },
      { status: 502 }
    );
  }

  const state = freshState(code, created.user.id);
  const { error: stateError } = await admin.auth.admin.updateUserById(created.user.id, {
    app_metadata: { ...(created.user.app_metadata ?? {}), verify: state },
  });
  if (stateError) {
    return Response.json(
      {
        error:
          "حسابك اتعمل، بس مقدرناش نحفظ كود التأكيد. ادخل من صفحة الدخول بنفس الإيميل وكلمة السر واطلب كود جديد.",
      },
      { status: 502 }
    );
  }

  return Response.json(
    {
      ok: true,
      needs_verification: true,
      needs_profile: !profileComplete,
      email,
      verify_token: signVerifyToken(created.user.id),
    },
    { status: 201 }
  );
}
