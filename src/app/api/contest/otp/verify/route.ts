import { contestDb } from "@/lib/contest/db";
import { requireApiParticipant, contestAuthErrorResponse } from "@/lib/contest/auth";
import { codeMatches } from "@/lib/contest/otp";
import { otpVerifySchema } from "@/lib/contest/schemas";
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
 * تأكيد الكود.
 *
 * الكود ما بيتخزنش صريحًا، فالمقارنة بتحصل على HMAC. المحاولات معدودة داخل
 * صف التحدي نفسه، والحد اليومي فوقها، والتحدي المستهلك ما بيتستخدمش تاني.
 * التحقق بيأكد الرقم فقط، ومش بيعمل أي موافقة تسويقية.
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

  if (!(await allowRequest("contest-otp-verify", participant.id, 3600, 20))) {
    return Response.json({ error: "محاولات كتير. جرّب بعد شوية." }, { status: 429 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "الطلب مش مظبوط." }, { status: 400 });
  }

  const parsed = otpVerifySchema.safeParse(body);
  if (!parsed.success) {
    return Response.json({ error: firstZodError(parsed.error, "الكود 6 أرقام.") }, { status: 400 });
  }

  const db = contestDb();
  const { data: challenge } = await db
    .from<{
      id: string;
      code_hash: string;
      expires_at: string;
      attempts: number;
      max_attempts: number;
      consumed_at: string | null;
    }>("contest_otp_challenges")
    .select("id, code_hash, expires_at, attempts, max_attempts, consumed_at")
    .eq("participant_id", participant.id)
    .is("consumed_at", null)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (!challenge) {
    return Response.json({ error: "مفيش كود شغال. اطلب كود جديد." }, { status: 409 });
  }
  if (challenge.consumed_at) {
    return Response.json({ error: "الكود ده اتستخدم. اطلب كود جديد." }, { status: 409 });
  }
  if (Date.parse(challenge.expires_at) <= Date.now()) {
    return Response.json({ error: "الكود انتهت صلاحيته. اطلب كود جديد." }, { status: 410 });
  }
  if (challenge.attempts >= challenge.max_attempts) {
    return Response.json(
      { error: "عدد المحاولات خلص. اطلب كود جديد." },
      { status: 429 }
    );
  }

  let ok = false;
  try {
    ok = codeMatches(participant.id, parsed.data.code, challenge.code_hash);
  } catch (error) {
    console.error("[contest] otp compare failed:", error instanceof Error ? error.message : String(error));
    return Response.json(
      { error: "إعدادات التحقق ناقصة على السيرفر. بلّغ فريق المنصة." },
      { status: 503 }
    );
  }

  if (!ok) {
    await db
      .from("contest_otp_challenges")
      .update({ attempts: challenge.attempts + 1 })
      .eq("id", challenge.id);
    const remaining = Math.max(0, challenge.max_attempts - (challenge.attempts + 1));
    return Response.json(
      { error: `الكود غلط. فاضل ${remaining} محاولة.`, remaining },
      { status: 400 }
    );
  }

  const now = new Date().toISOString();
  await db
    .from("contest_otp_challenges")
    // بنستهلك التحدي بس. حالة التسليم بتيجي من Meta، ومش بنكتبها من هنا:
    // التحقق من الكود حاجة، وتسليم الرسالة حاجة تانية خالص.
    .update({ consumed_at: now })
    .eq("id", challenge.id);

  const { error: updateError } = await db
    .from("contest_participants")
    // نفس القاعدة: التحقق ملكية، والتفعيل موافقة. الحالة بتتغير من شاشة الأدمن بس.
    .update({ whatsapp_verified_at: now })
    .eq("id", participant.id);

  if (updateError) {
    console.error("[contest] verify update failed:", updateError.message);
    return Response.json({ error: "اتأكد الكود، والحفظ فشل. جرّب تاني." }, { status: 500 });
  }

  return Response.json({ status: "verified", verified_at: now });
}
