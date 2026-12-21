import { contestDb } from "@/lib/contest/db";
import { requireApiParticipant, contestAuthErrorResponse } from "@/lib/contest/auth";
import {
  OTP_MAX_ATTEMPTS,
  OTP_RESEND_COOLDOWN_SECONDS,
  OTP_TTL_SECONDS,
  deliverEmailOtp,
  deliverOtp,
  emailOtpConfigured,
  generateOtpCode,
  hashCode,
  type OtpChannel,
} from "@/lib/contest/otp";
import { maskEmail } from "@/lib/contest/approval";
import { otpRequestSchema } from "@/lib/contest/schemas";
import { firstZodError } from "@/lib/validation";
import { allowRequest } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const maxDuration = 30;

function sameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  try {
    return new URL(origin).origin === new URL(request.url).origin;
  } catch {
    return false;
  }
}

/**
 * إرسال كود التحقق — على البريد أو واتساب.
 *
 * الترتيب مقصود: تحقق الهوية، ثم القناة، ثم الحدود، ثم تبريد إعادة الإرسال،
 * ثم الكتابة، ثم محاولة الإرسال، ثم تسجيل ما رجع فعلًا. الرد بيقول حالة
 * المزوّد كما هي: «sent» لما المزوّد يقبل، و«pending» لما مفيش مزوّد متصل.
 *
 * الكود بيفتح تحقق بس. ما بيفعّلش حساب: التفعيل قرار فريق المسابقة.
 */
export async function POST(request: Request) {
  if (!sameOrigin(request)) {
    return Response.json({ error: "الطلب ده مش مسموح من هنا." }, { status: 403 });
  }

  let context;
  try {
    context = await requireApiParticipant();
  } catch (error) {
    const response = contestAuthErrorResponse(error);
    if (response) return response;
    return Response.json({ error: "مش عارفين نتأكد من حسابك." }, { status: 500 });
  }

  const { participant } = context;

  let body: unknown = {};
  try {
    const text = await request.text();
    body = text ? JSON.parse(text) : {};
  } catch {
    return Response.json({ error: "الطلب مش مظبوط." }, { status: 400 });
  }

  const parsed = otpRequestSchema.safeParse(body ?? {});
  if (!parsed.success) {
    return Response.json(
      { error: firstZodError(parsed.error, "اختار قناة التحقق.") },
      { status: 400 }
    );
  }
  const channel: OtpChannel = parsed.data.channel;

  const alreadyVerified =
    channel === "email" ? Boolean(participant.email_verified_at) : Boolean(participant.whatsapp_verified_at);
  if (alreadyVerified) {
    return Response.json({ status: "already_verified", channel });
  }

  // البريد: الحساب نفسه هو العنوان، ومفيش عنوان جاي من المتصفح.
  const email = context.email;
  if (channel === "email") {
    if (!email) {
      return Response.json(
        { error: "حسابك مش عليه بريد. ضيف بريد من إعدادات الحساب الأول." },
        { status: 409 }
      );
    }
    if (!emailOtpConfigured()) {
      return Response.json(
        {
          error: "إرسال البريد مش متظبط على السيرفر دلوقتي. جرّب قناة تانية أو كلّمنا.",
          channel,
        },
        { status: 503 }
      );
    }
  }

  // حد عام لكل مشارك، وحد أضيق للساعة، وسقف يومي: ثلاث طبقات قبل أي إرسال.
  if (!(await allowRequest("contest-otp", participant.id, 3600, 5))) {
    return Response.json({ error: "طلبات كتير. جرّب بعد ساعة." }, { status: 429 });
  }

  const db = contestDb();
  const { data: latest } = await db
    .from<{ id: string; resend_available_at: string; consumed_at: string | null }>(
      "contest_otp_challenges"
    )
    .select("id, resend_available_at, consumed_at")
    .eq("participant_id", participant.id)
    .is("consumed_at", null)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (latest) {
    const waitMs = Date.parse(latest.resend_available_at) - Date.now();
    if (Number.isFinite(waitMs) && waitMs > 0) {
      return Response.json(
        {
          status: "cooldown",
          retry_in_seconds: Math.ceil(waitMs / 1000),
          error: "استنى شوية قبل ما تطلب كود تاني.",
        },
        { status: 429 }
      );
    }
  }

  const code = generateOtpCode();
  let codeHash: string;
  try {
    codeHash = hashCode(participant.id, code);
  } catch (error) {
    console.error("[contest] otp hash failed:", error instanceof Error ? error.message : String(error));
    return Response.json(
      { error: "إعدادات التحقق ناقصة على السيرفر. بلّغ فريق المنصة." },
      { status: 503 }
    );
  }
  const now = Date.now();
  const expiresAt = new Date(now + OTP_TTL_SECONDS * 1000).toISOString();
  const resendAt = new Date(now + OTP_RESEND_COOLDOWN_SECONDS * 1000).toISOString();

  const { data: challenge, error: insertError } = await db
    .from<{ id: string }>("contest_otp_challenges")
    .insert({
      participant_id: participant.id,
      channel,
      code_hash: codeHash,
      expires_at: expiresAt,
      max_attempts: OTP_MAX_ATTEMPTS,
      resend_available_at: resendAt,
      provider_status: "pending",
    })
    .select("id")
    .single();

  if (insertError || !challenge) {
    console.error("[contest] otp insert failed:", insertError?.message ?? "no row");
    return Response.json({ error: "مقدرناش نجهّز الكود. جرّب تاني." }, { status: 500 });
  }

  const delivery =
    channel === "email" && email
      ? await deliverEmailOtp(email, code)
      : await deliverOtp(participant.whatsapp_number, code);

  await db
    .from("contest_otp_challenges")
    .update({
      provider: delivery.provider,
      provider_status: delivery.status === "sent" ? "sent" : delivery.status === "failed" ? "failed" : "pending",
      provider_message_id: delivery.messageId ?? null,
    })
    .eq("id", challenge.id);

  return Response.json({
    status: delivery.status,
    channel,
    provider: delivery.provider,
    // العنوان اللي اتبعت عليه، مقنّع: الشاشة تطمّن الطالب من غير ما تكشف بريده كامل.
    target: channel === "email" ? maskEmail(email) : null,
    expires_in_seconds: OTP_TTL_SECONDS,
    resend_in_seconds: OTP_RESEND_COOLDOWN_SECONDS,
    max_attempts: OTP_MAX_ATTEMPTS,
    detail: delivery.detail ?? null,
    // الشاشة بتقول للطالب الحقيقة: اتبعت، ولا مستني مزوّد، ولا فشل.
    message:
      delivery.status === "sent"
        ? channel === "email"
          ? "بعتنالك كود على بريدك."
          : "بعتنالك كود على واتساب."
        : delivery.status === "pending"
          ? "الكود اتجهّز، ومزوّد واتساب لسه مش متوصل عندنا. جرّب البريد أو بعد شوية."
          : "مقدرناش نبعت الكود دلوقتي. جرّب تاني.",
  });
}
