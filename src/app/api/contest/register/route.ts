import { contestDb } from "@/lib/contest/db";
import { getContestContext, contestAuthErrorResponse, ContestAuthError } from "@/lib/contest/auth";
import { participantProfileSchema } from "@/lib/contest/schemas";
import { CONSENT_VERSION, CONTEST_CONSENTS } from "@/lib/contest/config";
import type { ParticipantRow } from "@/lib/contest/types";
import { isVerified } from "@/lib/contest/approval";
import { emailOtpConfigured, whatsappLinkConfigured } from "@/lib/contest/otp";
import { allowRequest } from "@/lib/rate-limit";
import { firstZodError } from "@/lib/validation";
import { normalizeEgyptPhone } from "@/lib/utils";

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
 * تسجيل المشارك في المسابقة.
 *
 * الهوية هي حساب المنصة نفسه: user_id من الجلسة، ومفيش أي معرّف مستخدم
 * جاي من المتصفح. السنتر بيتشتق من رابط طالب المدرس إن وُجد، مش من اختيار حر.
 */
export async function POST(request: Request) {
  if (!sameOrigin(request)) {
    return Response.json({ error: "الطلب ده مش مسموح من هنا." }, { status: 403 });
  }

  let context;
  try {
    context = await getContestContext();
    if (!context) throw new ContestAuthError();
  } catch (error) {
    const response = contestAuthErrorResponse(error);
    if (response) return response;
    return Response.json({ error: "مش عارفين نتأكد من حسابك." }, { status: 500 });
  }

  if (!context.contest) {
    return Response.json({ error: "مفيش مسابقة مفتوحة دلوقتي." }, { status: 409 });
  }

  if (!(await allowRequest("contest-register", context.userId, 3600, 10))) {
    return Response.json({ error: "محاولات كثيرة. جرّب بعد شوية." }, { status: 429 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "الطلب مش مظبوط." }, { status: 400 });
  }

  const parsed = participantProfileSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json(
      { error: firstZodError(parsed.error, "البيانات ناقصة أو مش مظبوطة.") },
      { status: 400 }
    );
  }
  const data = parsed.data;

  // موافقة المشاركة إلزامية، والباقي اختياري بحالته.
  const participation = data.consents.find((c) => c.type === "participation");
  if (!participation?.granted) {
    return Response.json({ error: "الموافقة على المشاركة مطلوبة." }, { status: 400 });
  }

  const phoneDigits = data.whatsapp.replace(/[^\d]/g, "");
  const whatsapp = normalizeEgyptPhone(data.whatsapp) ?? phoneDigits;
  if (whatsapp.length < 8 || whatsapp.length > 15) {
    return Response.json({ error: "رقم الواتساب مش مظبوط." }, { status: 400 });
  }

  const db = contestDb();

  // السنتر: من رابط طالب المدرس، لا من إدخال حر.
  const { data: roster } = await db
    .from<{ teacher_id: string }>("students")
    .select("teacher_id")
    .eq("portal_user_id", context.userId)
    .maybeSingle();

  const centerId = roster?.teacher_id ?? null;

  const displayName = (data.display_name ?? data.full_name).trim().slice(0, 40);

  // الحالة الموجودة بتتحفظ: تعديل البيانات مش بيرجّع مشارك متفعّل لطابور
  // المراجعة، ومش بيرفع إيقافًا. التسجيل الأول هو اللي بيساوي registered.
  const { data: existing } = await db
    .from<{ participant_status: ParticipantRow["participant_status"] }>("contest_participants")
    .select("participant_status")
    .eq("contest_id", context.contest.id)
    .eq("user_id", context.userId)
    .maybeSingle();

  const { data: participant, error: upsertError } = await db
    .from<ParticipantRow>("contest_participants")
    .upsert(
      {
        contest_id: context.contest.id,
        user_id: context.userId,
        full_name: data.full_name,
        display_name: displayName,
        whatsapp_number: whatsapp,
        academic_track: data.academic_track,
        educational_system: data.educational_system,
        governorate: data.governorate,
        center_id: centerId,
        grade_id: data.grade_id ?? null,
        participant_status: existing?.participant_status ?? "registered",
      },
      { onConflict: "contest_id,user_id" }
    )
    .select("*")
    .single();

  if (upsertError || !participant) {
    console.error("[contest] register failed:", upsertError?.message ?? "no row");
    return Response.json({ error: "مقدرناش نحفظ بياناتك. جرّب تاني." }, { status: 500 });
  }

  const now = new Date().toISOString();
  const consentRows = CONTEST_CONSENTS.map((definition) => {
    const input = data.consents.find((c) => c.type === definition.type);
    const granted = Boolean(input?.granted);
    return {
      participant_id: participant.id,
      consent_type: definition.type,
      consent_version: CONSENT_VERSION,
      granted,
      granted_at: granted ? now : null,
      revoked_at: null,
    };
  });

  const { error: consentError } = await db
    .from("contest_consents")
    .upsert(consentRows, {
      onConflict: "participant_id,consent_type,consent_version",
    });

  if (consentError) {
    console.error("[contest] consent write failed:", consentError.message);
    return Response.json(
      { error: "اتحفظت بياناتك، والموافقات ما اتحفظتش. افتح الصفحة وجرّب تاني." },
      { status: 500 }
    );
  }

  return Response.json({
    ok: true,
    participant_id: participant.id,
    needs_verification: !isVerified(participant),
    needs_whatsapp_verification: !participant.whatsapp_verified_at,
    // القنوات المتاحة دلوقتي على السيرفر. الشاشة بترسم اللي موجود بس.
    channels: {
      email: Boolean(context.email) && emailOtpConfigured(),
      whatsapp: whatsappLinkConfigured(),
    },
    participant_status: participant.participant_status,
    center_linked: Boolean(centerId),
    next: "/contest/upload",
  });
}
