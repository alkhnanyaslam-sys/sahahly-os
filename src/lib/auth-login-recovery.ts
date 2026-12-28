import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/server";
import {
  findAuthUserByEmail,
  isEmailNotConfirmedError,
  normalizeEmail,
} from "@/lib/auth-user-lookup";
import { isMailQuotaExhausted, MAIL_QUOTA_MESSAGE } from "@/lib/mail-quota";
import { allowRequest } from "@/lib/rate-limit";
import { passwordProofKey } from "@/lib/rate-limit-policy";
import {
  RESEND_COOLDOWN_MS,
  canResend,
  freshState,
  generateCode,
  readVerifyState,
  sendCodeMail,
  signVerifyToken,
} from "@/lib/verification";

/**
 * استرجاع حساب بريده لسه مش متأكد من شاشة الدخول، للطالب والمدرس معًا.
 *
 * كلمة السر الصح هي إثبات صاحب الحساب، وبعدها واحد من طريقين:
 * - التحقق بالبريد شغال: بنبعت كود جديد وبنديله توكن لشاشة الكود.
 *   التأكيد نفسه لسه محتاج الكود — كلمة السر لوحدها ما بتأكدش بريد.
 * - التحقق مقفول (حسابات قديمة اتعملت قبل خطوة الكود): بنأكد البريد
 *   وبنكمّل الدخول، عشان محدش يفضل مقفول بره حسابه للأبد.
 *
 * كل فشل بحث/شبكة بيترجم «جرّب تاني» (٥٠٣) مش «كلمة السر غلط» (٤٠١):
 * الخلط ده هو اللي كان بيخلي طالب سجّل وخرج يترفض بنفس إيميله وكلمة
 * سره وهو فاكر إن بياناته غلط.
 */

export interface RecoveryResult {
  status: number;
  body: Record<string, unknown>;
}

function fail(status: number, error: string): RecoveryResult {
  return { status, body: { error } };
}

const BUSY = "الخادم مشغول دلوقتي. جرّب تاني بعد ثواني.";
const WRONG = "الإيميل أو كلمة السر مش صح.";

function anonClient() {
  return createSupabaseClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL as string,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY as string,
    {
      auth: { autoRefreshToken: false, persistSession: false },
      // مهلة صريحة: من غيرها الطلب بيعلّق لحد مهلة المنصة تحت التشبع.
      global: {
        fetch: (input: RequestInfo | URL, init?: RequestInit) =>
          fetch(input, {
            ...init,
            signal: init?.signal
              ? AbortSignal.any([init.signal, AbortSignal.timeout(10_000)])
              : AbortSignal.timeout(10_000),
          }),
      },
    }
  );
}

type PasswordProof =
  | { kind: "ok"; userId: string | null }
  | { kind: "wrong" }
  | { kind: "busy" };

/**
 * يثبت كلمة السر من غير ما يعمل جلسة: الدخول بينجح للحساب المؤكد،
 * وبيترفض بـ«not confirmed» بس للحساب غير المؤكد وكلمة سره صح.
 * أي رفض تاني: كلمة سر غلط فعلًا، أو خدمة مشغولة لو الخطأ شبكي.
 */
async function provePassword(email: string, password: string): Promise<PasswordProof> {
  const { data, error } = await anonClient().auth.signInWithPassword({
    email,
    password,
  });

  if (!error && data.user) return { kind: "ok", userId: data.user.id };
  if (isEmailNotConfirmedError(error?.message)) return { kind: "ok", userId: null };
  if (error && /timeout|abort|fetch|network|5\d\d/i.test(error.message)) {
    return { kind: "busy" };
  }
  return { kind: "wrong" };
}

async function resolveUser(email: string, userId: string | null) {
  const admin = createAdminClient();
  if (userId) {
    const { data, error } = await admin.auth.admin.getUserById(userId);
    if (error || !data?.user) return { admin, user: null, lookupFailed: true };
    return { admin, user: data.user, lookupFailed: false };
  }
  const found = await findAuthUserByEmail(admin, email);
  return { admin, user: found.user, lookupFailed: found.lookupFailed };
}

/**
 * سقف محاولات إثبات كلمة السر لكل بريد، قبل provePassword نفسه:
 * حدّ الـ IP في الراوتات ما يمنعش تخمين موزع على عناوين كتير ضد
 * بريد واحد (ولا التنقل بين راوت الطالب والمدرس). ١٠ محاولات كل
 * ١٠ دقائق — نفس سقف الـ IP — والعدّاد هنا fail-closed (bucket
 * حساس في rate-limit-policy) فعطله ما يفتحش التخمين.
 */
async function passwordProofAllowed(email: string): Promise<boolean> {
  return allowRequest("prove-password-email", passwordProofKey(email), 600, 10);
}

/** التحقق شغال: كود جديد + توكن شاشة الكود، بعد إثبات كلمة السر. */
export async function resendVerificationForLogin(
  rawEmail: string,
  password: string
): Promise<RecoveryResult> {
  const email = normalizeEmail(rawEmail);
  if (!(await passwordProofAllowed(email))) {
    return fail(429, "محاولات كثيرة. حاول بعد شوية.");
  }
  const proof = await provePassword(email, password);
  if (proof.kind === "wrong") return fail(401, WRONG);
  if (proof.kind === "busy") return fail(503, BUSY);

  const { admin, user, lookupFailed } = await resolveUser(email, proof.userId);
  if (lookupFailed) return fail(503, BUSY);
  if (!user) return fail(401, WRONG);

  if (user.email_confirmed_at) {
    return fail(400, "بريدك متأكد بالفعل. ادخل ببريدك وكلمة السر.");
  }

  const state = readVerifyState(user.app_metadata ?? null);
  if (!canResend(state)) {
    const sentAt = state?.sent_at ? Date.parse(state.sent_at) : 0;
    const waitMs = Math.max(0, RESEND_COOLDOWN_MS - (Date.now() - sentAt));
    return {
      status: 429,
      body: {
        error: `استنى ${Math.ceil(waitMs / 1000)} ثانية قبل ما تطلب كود جديد.`,
        retry_after_seconds: Math.ceil(waitMs / 1000),
      },
    };
  }

  // سقف لكل حساب فوق حدّ الـIP في الراوتات: كلمة السر وحدها ما تفتحش
  // إغراق بريد صاحب الحساب بأكواد من عناوين موزعة.
  if (!(await allowRequest("resend-verify-login-account", user.id, 3600, 6))) {
    return fail(429, "محاولات كثيرة. حاول بعد شوية.");
  }

  const code = generateCode();
  try {
    await sendCodeMail(email, code, user.user_metadata?.name as string | undefined);
  } catch (err) {
    if (isMailQuotaExhausted(err)) {
      return {
        status: 503,
        body: { error: MAIL_QUOTA_MESSAGE, code: "MAIL_QUOTA_EXHAUSTED" },
      };
    }
    return fail(502, "مقدرناش نبعت الكود دلوقتي. جرّب تاني بعد شوية.");
  }

  const { error: saveError } = await admin.auth.admin.updateUserById(user.id, {
    app_metadata: { ...(user.app_metadata ?? {}), verify: freshState(code, user.id) },
  });
  if (saveError) {
    // الكود اتبعت بس حالته ما اتحفظتش، فمش هيتقبل. نقولها صريحة بدل
    // ما نسيبه يجرب كود ميت ويفتكر إن المشكلة عنده.
    return fail(502, "بعتنا الكود بس مقدرناش نحفظه. اطلب كود جديد بعد دقيقة.");
  }

  return {
    status: 200,
    body: { ok: true, email, verify_token: signVerifyToken(user.id) },
  };
}

export type LegacyAudience = "student" | "teacher";

/**
 * التحقق مقفول: حساب قديم غير مؤكد وكلمة سره صح بيتأكد ويدخل.
 * بنشترط وجود ملف الطالب/المدرس عشان الباب ده ما يأكدش حسابات
 * من نوع تاني بالغلط.
 */
export async function confirmLegacyUnconfirmedForLogin(
  rawEmail: string,
  password: string,
  audience: LegacyAudience
): Promise<RecoveryResult> {
  const email = normalizeEmail(rawEmail);
  if (!(await passwordProofAllowed(email))) {
    return fail(429, "محاولات كثيرة. حاول بعد شوية.");
  }
  const proof = await provePassword(email, password);
  if (proof.kind === "wrong") return fail(401, WRONG);
  if (proof.kind === "busy") return fail(503, BUSY);

  const { admin, user, lookupFailed } = await resolveUser(email, proof.userId);
  if (lookupFailed) return fail(503, BUSY);
  if (!user) return fail(401, WRONG);

  if (user.email_confirmed_at) return { status: 200, body: { ok: true } };

  const profileQuery =
    audience === "student"
      ? admin.from("student_profiles").select("user_id").eq("user_id", user.id)
      : admin.from("teachers").select("id").eq("id", user.id);
  const { data: profile, error: profileError } = await profileQuery.maybeSingle();

  if (profileError) return fail(503, BUSY);

  // كلمة السر لوحدها ما تأكدش بريد مربوط بهوية مساعد: أي حد يسجّل طالب
  // بإيميل مساعد مدعوّ ويأكده من هنا كان بيورث صلاحيات المساعد على
  // بيانات المدرس (الربط في auth.ts بالإيميل المؤكد). المساعد يأكد
  // بريده بكود يوصل لصندوقه، أو المدرس يربطه بحسابه صراحة.
  const { data: assistant, error: assistantError } = await admin
    .from("assistants")
    .select("id")
    .ilike("email", email.replace(/[%_\\]/g, "\\$&"))
    .maybeSingle();
  if (assistantError) return fail(503, BUSY);
  if (assistant && assistant.id !== user.id) {
    return fail(
      403,
      "البريد ده مربوط بحساب مساعد. تأكيده لازم يكون بكود يوصل لبريدك نفسه، مش بكلمة السر بس. اطلب كود تأكيد واكتبه."
    );
  }

  if (!profile) {
    return fail(
      403,
      audience === "student" ? "الحساب ده مش حساب طالب." : "الحساب ده مش حساب مدرس."
    );
  }

  const { error: confirmError } = await admin.auth.admin.updateUserById(user.id, {
    email_confirm: true,
  });
  if (confirmError) return fail(503, "مقدرناش نأكد الحساب دلوقتي. جرّب تاني.");

  return { status: 200, body: { ok: true } };
}
