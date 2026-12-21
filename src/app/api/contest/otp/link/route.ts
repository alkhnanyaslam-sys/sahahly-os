import { contestDb } from "@/lib/contest/db";
import { requireApiParticipant, contestAuthErrorResponse } from "@/lib/contest/auth";
import {
  OTP_MAX_ATTEMPTS,
  OTP_RESEND_COOLDOWN_SECONDS,
  OTP_TTL_SECONDS,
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
 * كود تحقق بيبعته الطالب هو — من غير أي رسالة مُبادَرة مننا.
 *
 * الفلو: بنعمل تحدي عادي بنفس `code_hash` اللي مسار الإرسال بيستخدمه، بس بدل
 * ما نبعت الرسالة، بنرجع للطالب الكود ولينك `wa.me` على رقم المسابقة. هو
 * بيبعت الكود بنفسه، والـwebhook بيطابقه ويفعّل حسابه.
 *
 * مفيش رسالة صادرة = مفيش فلوس ومفيش وسيلة دفع على حساب Meta.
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

  const businessNumber = (process.env.WHATSAPP_CONTEST_NUMBER ?? "").replace(/\D/g, "");
  if (businessNumber.length < 8) {
    // الرقم لسه مش متظبط: بنقولها صريحة بدل ما نرجع لينك مكسور.
    return Response.json(
      { error: "رقم واتساب المسابقة لسه مش متظبط. كلّمنا على واتساب الموقع." },
      { status: 503 }
    );
  }

  if (!(await allowRequest("contest-otp-link", participant.id, 3600, 10))) {
    return Response.json({ error: "طلبات كتير. جرّب بعد ساعة." }, { status: 429 });
  }

  const db = contestDb();
  const code = generateOtpCode();
  const now = Date.now();
  const expiresAt = new Date(now + OTP_TTL_SECONDS * 1000).toISOString();
  const resendAt = new Date(now + OTP_RESEND_COOLDOWN_SECONDS * 1000).toISOString();

  const { data: challenge, error: insertError } = await db
    .from<{ id: string }>("contest_otp_challenges")
    .insert({
      participant_id: participant.id,
      channel: "whatsapp",
      code_hash: hashCode(participant.id, code),
      expires_at: expiresAt,
      max_attempts: OTP_MAX_ATTEMPTS,
      resend_available_at: resendAt,
      provider: "student_sent",
      provider_status: "pending",
    })
    .select("id")
    .single();

  if (insertError || !challenge) {
    console.error("[contest] otp link insert failed:", insertError?.message ?? "no row");
    return Response.json({ error: "مقدرناش نجهّز الكود. جرّب تاني." }, { status: 500 });
  }

  const text = encodeURIComponent(`كود المسابقة: ${code}`);
  return Response.json({
    status: "link",
    code,
    wa_link: `https://wa.me/${businessNumber}?text=${text}`,
    business_number: businessNumber,
    expires_in_seconds: OTP_TTL_SECONDS,
    max_attempts: OTP_MAX_ATTEMPTS,
  });
}
