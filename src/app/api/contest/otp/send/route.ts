import { contestDb } from "@/lib/contest/db";
import { requireApiParticipant, contestAuthErrorResponse } from "@/lib/contest/auth";
import {
  OTP_MAX_ATTEMPTS,
  OTP_RESEND_COOLDOWN_SECONDS,
  OTP_TTL_SECONDS,
  deliverOtp,
  generateOtpCode,
  hashCode,
} from "@/lib/contest/otp";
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
 * إرسال كود التحقق.
 *
 * الترتيب مقصود: تحقق الهوية، ثم الحدود، ثم تبريد إعادة الإرسال، ثم الكتابة،
 * ثم محاولة الإرسال، ثم تسجيل ما رجع فعلًا. الرد بيقول حالة المزوّد كما هي:
 * «sent» لما Meta تقبل، و«pending» لما مفيش مزوّد متصل.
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

  if (participant.whatsapp_verified_at) {
    return Response.json({ status: "already_verified" });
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
      channel: "whatsapp",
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

  const delivery = await deliverOtp(participant.whatsapp_number, code);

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
    provider: delivery.provider,
    expires_in_seconds: OTP_TTL_SECONDS,
    resend_in_seconds: OTP_RESEND_COOLDOWN_SECONDS,
    max_attempts: OTP_MAX_ATTEMPTS,
    detail: delivery.detail ?? null,
    // الشاشة بتقول للطالب الحقيقة: اتبعت، ولا مستني مزوّد، ولا فشل.
    message:
      delivery.status === "sent"
        ? "بعتنالك كود على واتساب."
        : delivery.status === "pending"
          ? "الكود اتجهّز، ومزوّد واتساب لسه مش متوصل عندنا. جرّب بعد شوية."
          : "مقدرناش نبعت الكود دلوقتي. جرّب تاني.",
  });
}
