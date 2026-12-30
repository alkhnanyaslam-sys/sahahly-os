import { contestDb } from "@/lib/contest/db";
import { getContestContext, contestAuthErrorResponse, ContestAuthError } from "@/lib/contest/auth";
import { participantProfileSchema } from "@/lib/contest/schemas";
import { CONSENT_VERSION, CONTEST_CONSENTS } from "@/lib/contest/config";
import type { ParticipantRow } from "@/lib/contest/types";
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
    .limit(1)
    .maybeSingle();

  const centerId = roster?.teacher_id ?? null;

  const displayName = (data.display_name ?? data.full_name).trim().slice(0, 40);

  const profile = {
    full_name: data.full_name,
    display_name: displayName,
    whatsapp_number: whatsapp,
    academic_track: data.academic_track,
    educational_system: data.educational_system,
    governorate: data.governorate,
    center_id: centerId,
    grade_id: data.grade_id ?? null,
  };

  // إعادة التسجيل مش تسجيل جديد: تغيير الرقم يلغي توثيقه (التوثيق كان
  // للرقم القديم، والجديد ممكن يكون رقم حد تاني)، وحالة المشارك اللي
  // الإدارة حطتها (قبول/إيقاف) ما تتصفّرش لـ registered كل مرة.
  const contestId = context.contest.id;
  const userId = context.userId;
  async function saveParticipant(): Promise<ParticipantRow | null> {
    const { data: existing } = await db
      .from<ParticipantRow>("contest_participants")
      .select("*")
      .eq("contest_id", contestId)
      .eq("user_id", userId)
      .maybeSingle();

    if (existing) {
      const sameNumber =
        (normalizeEgyptPhone(existing.whatsapp_number) ?? existing.whatsapp_number) ===
        whatsapp;
      const { data: updated, error } = await db
        .from<ParticipantRow>("contest_participants")
        .update({
          ...profile,
          whatsapp_verified_at: sameNumber ? existing.whatsapp_verified_at : null,
        })
        .eq("id", existing.id)
        .select("*")
        .single();
      if (error || !updated) {
        console.error("[contest] register update failed:", error?.message ?? "no row");
        return null;
      }
      return updated;
    }

    const { data: inserted, error } = await db
      .from<ParticipantRow>("contest_participants")
      .insert({
        ...profile,
        contest_id: contestId,
        user_id: userId,
        participant_status: "registered",
        whatsapp_verified_at: null,
      })
      .select("*")
      .single();
    if (!error && inserted) return inserted;
    // سباق تسجيلين في نفس اللحظة: الصف اتعمل بين القراءة والإدخال،
    // نعيد كتحديث بيحافظ على الحالة والتوثيق بدل ما نفشل.
    if (error?.code === "23505") return saveParticipant();
    console.error("[contest] register insert failed:", error?.message ?? "no row");
    return null;
  }

  const participant = await saveParticipant();
  if (!participant) {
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
    needs_whatsapp_verification: !participant.whatsapp_verified_at,
    center_linked: Boolean(centerId),
    next: "/contest/upload",
  });
}
